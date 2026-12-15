import { Inject, Injectable, Logger } from '@nestjs/common';
import { type Queue } from 'bullmq';
import { InlineKeyboard } from 'grammy';
import { Redis } from 'ioredis';
import { PrismaService } from '../../prisma/prisma.service';
import { GROUP_PLAY } from '../../queues/queues.module';
import { REDIS } from '../../redis/redis.module';
import { addToGroupLink, miniAppLink } from '../bot/bot-links';
import { type BotLocale, botLocale, botText } from '../bot/bot.messages';
import { BotService } from '../bot/bot.service';
import {
  boardText,
  closedQuestionText,
  QUIZ_FIRST_SHOWN,
  QUIZ_LETTERS,
  QUIZ_QUESTIONS,
  QUIZ_ROUNDS_PER_HOUR,
  QUIZ_SECONDS,
  questionText,
  quizPoints,
  roundId,
} from './group-quiz';
import { GroupRewardsService } from './group-rewards.service';
import { chatGone, withRetryAfter } from './telegram-retry';

/** A round's Redis state outlives its few minutes of play by a wide margin, then disappears. */
const ROUND_TTL_SEC = 60 * 60;
/** Safety net: a lost round frees the chat after this long even if no close job ever ran. */
const ACTIVE_TTL_SEC = 10 * 60;
/** Fewer questions than this in the starter's language and the round falls back to Uzbek. */
const MIN_QUESTIONS = 3;

export const QUIZ_CLOSE_JOB = 'quiz-close';

export type QuizStart = 'started' | 'running' | 'limit' | 'empty' | 'failed';
export type QuizAnswer = 'accepted' | 'again' | 'late';

interface Round {
  chatId: number;
  locale: BotLocale;
  ids: string[];
  correct: number[];
  starter: string;
}

const keys = {
  active: (chatId: number) => `gq:active:${chatId}`,
  hour: (chatId: number, hour: number) => `gq:hour:${chatId}:${hour}`,
  round: (rid: string) => `gq:round:${rid}`,
  answers: (rid: string, n: number) => `gq:ans:${rid}:${n}`,
  names: (rid: string) => `gq:names:${rid}`,
  score: (rid: string) => `gq:score:${rid}`,
  closed: (rid: string, n: number) => `gq:closed:${rid}:${n}`,
};

/**
 * In-chat quiz for groups (Q120): five Davra BLITZ questions, answered with inline buttons, so it
 * works in groups where privacy mode hides ordinary messages from the bot. Correct answers stay in
 * Redis on the server; each question message is edited once, when its 30 seconds are up (worker).
 */
@Injectable()
export class GroupQuizService {
  private readonly logger = new Logger(GroupQuizService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly bots: BotService,
    private readonly rewards: GroupRewardsService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(GROUP_PLAY) private readonly queue: Queue,
  ) {}

  async start(
    chatId: number,
    starterName: string,
    locale: BotLocale,
    now = new Date(),
  ): Promise<QuizStart> {
    const rid = roundId();
    const locked = await this.redis.set(keys.active(chatId), rid, 'EX', ACTIVE_TTL_SEC, 'NX');
    if (!locked) return 'running';
    const release = () => this.releaseIfOwner(chatId, rid);

    const hourKey = keys.hour(chatId, Math.floor(now.getTime() / 3_600_000));
    const started = await this.redis.incr(hourKey);
    if (started === 1) await this.redis.expire(hourKey, 3_700);
    if (started > QUIZ_ROUNDS_PER_HOUR) {
      await release();
      return 'limit';
    }

    let questions = await this.pick(locale);
    if (questions.length < MIN_QUESTIONS && locale !== 'uz') questions = await this.pick('uz');
    if (questions.length < MIN_QUESTIONS) {
      await release();
      return 'empty';
    }

    const round: Round = {
      chatId,
      locale,
      ids: questions.map((q) => q.id),
      correct: questions.map((q) => q.correct),
      starter: starterName,
    };
    await this.redis.set(keys.round(rid), JSON.stringify(round), 'EX', ROUND_TTL_SEC);
    const ok = await this.ask(rid, round, 0, now);
    if (!ok) {
      await release();
      return 'failed';
    }
    return 'started';
  }

  /** One answer per person per question, accepted until the question is closed. */
  async answer(
    rid: string,
    n: number,
    choice: number,
    telegramId: number,
    name: string,
    now = new Date(),
  ): Promise<QuizAnswer> {
    const round = await this.load(rid);
    if (!round || n >= round.ids.length) return 'late';
    if ((await this.redis.exists(keys.closed(rid, n))) > 0) return 'late';
    const stored = await this.redis.hsetnx(
      keys.answers(rid, n),
      String(telegramId),
      `${choice}:${now.getTime()}`,
    );
    if (stored === 0) return 'again';
    await this.redis.expire(keys.answers(rid, n), ROUND_TTL_SEC);
    await this.redis.hset(keys.names(rid), String(telegramId), name);
    await this.redis.expire(keys.names(rid), ROUND_TTL_SEC);
    await this.rewards.notePlayer(round.chatId, telegramId);
    return 'accepted';
  }

  /**
   * Worker job, 30 s after a question was asked: scores it once, edits the question to show the
   * right answer, then asks the next one or posts the leaderboard.
   */
  async close(rid: string, n: number, now = new Date()): Promise<void> {
    const first = await this.redis.set(keys.closed(rid, n), '1', 'EX', ROUND_TTL_SEC, 'NX');
    if (!first) return;
    const round = await this.load(rid);
    if (!round) return;
    const question = await this.prisma.blitzQuestion.findUnique({
      where: { id: round.ids[n] ?? '' },
      select: { text: true, options: true },
    });
    const meta = await this.redis.hgetall(`${keys.round(rid)}:asked`);
    const askedAt = Number(meta[`at:${n}`] ?? now.getTime());
    const messageId = Number(meta[`msg:${n}`] ?? 0);
    const correct = round.correct[n] ?? -1;

    const answers = await this.redis.hgetall(keys.answers(rid, n));
    const names = await this.redis.hgetall(keys.names(rid));
    const right = Object.entries(answers)
      .map(([id, value]) => {
        const [choice, at] = value.split(':');
        return { id, choice: Number(choice), at: Number(at) };
      })
      .filter((a) => a.choice === correct)
      .sort((a, b) => a.at - b.at);
    for (const a of right) {
      await this.redis.zincrby(keys.score(rid), quizPoints(a.at - askedAt), a.id);
    }
    // Everyone who answered shows on the board, also with 0 points.
    for (const id of Object.keys(answers)) await this.redis.zincrby(keys.score(rid), 0, id);
    await this.redis.expire(keys.score(rid), ROUND_TTL_SEC);

    if (question && messageId > 0) {
      const text = closedQuestionText(
        round.locale,
        { ...question, correct },
        n + 1,
        round.ids.length,
        right.slice(0, QUIZ_FIRST_SHOWN).map((a) => names[a.id] ?? '🙂'),
        Object.keys(answers).length,
      );
      try {
        // No reply_markup: the answer buttons go away once the question is closed.
        await withRetryAfter(() =>
          this.bots.bot.api.editMessageText(round.chatId, messageId, text),
        );
      } catch (error) {
        this.logger.warn(`quiz ${rid} edit failed: ${String(error)}`);
        if (chatGone(error)) {
          await this.releaseIfOwner(round.chatId, rid);
          return;
        }
      }
    }

    if (n + 1 < round.ids.length) {
      const ok = await this.ask(rid, round, n + 1, now);
      if (!ok) await this.releaseIfOwner(round.chatId, rid);
      return;
    }
    await this.finish(rid, round, names);
  }

  private async ask(rid: string, round: Round, n: number, now: Date): Promise<boolean> {
    const question = await this.prisma.blitzQuestion.findUnique({
      where: { id: round.ids[n] ?? '' },
      select: { text: true, options: true },
    });
    if (!question) return false;
    let text = questionText(round.locale, question, n + 1, round.ids.length);
    if (n === 0) {
      const intro = botText(round.locale, 'quizStarted', {
        name: round.starter,
        total: round.ids.length,
        seconds: QUIZ_SECONDS,
      });
      text = `${intro}\n\n${text}`;
    }
    const keyboard = new InlineKeyboard();
    question.options.forEach((_, i) =>
      keyboard.text(QUIZ_LETTERS[i] ?? '?', `gq:a:${rid}:${n}:${i}`),
    );
    try {
      const sent = await withRetryAfter(() =>
        this.bots.bot.api.sendMessage(round.chatId, text, { reply_markup: keyboard }),
      );
      await this.redis.hset(`${keys.round(rid)}:asked`, {
        [`msg:${n}`]: String(sent.message_id),
        [`at:${n}`]: String(now.getTime()),
      });
      await this.redis.expire(`${keys.round(rid)}:asked`, ROUND_TTL_SEC);
    } catch (error) {
      this.logger.warn(`quiz ${rid} question ${n} not sent: ${String(error)}`);
      return false;
    }
    await this.queue.add(
      QUIZ_CLOSE_JOB,
      { rid, n },
      {
        delay: QUIZ_SECONDS * 1000,
        jobId: `gq-${rid}-${n}`,
        attempts: 3,
        backoff: { type: 'fixed', delay: 5_000 },
      },
    );
    return true;
  }

  private async finish(rid: string, round: Round, names: Record<string, string>): Promise<void> {
    const flat = await this.redis.zrevrange(keys.score(rid), 0, -1, 'WITHSCORES');
    const rows: { name: string; points: number }[] = [];
    for (let i = 0; i + 1 < flat.length; i += 2) {
      rows.push({ name: names[flat[i]!] ?? '🙂', points: Number(flat[i + 1]) });
    }
    const keyboard = new InlineKeyboard()
      .text(botText(round.locale, 'quizAgain'), 'gq:start')
      .row()
      .url(botText(round.locale, 'bashoratAddGroup'), addToGroupLink(this.bots.links, 'quiz'))
      .row()
      .url(botText(round.locale, 'openApp'), miniAppLink(this.bots.links));
    try {
      await withRetryAfter(() =>
        this.bots.bot.api.sendMessage(round.chatId, boardText(round.locale, rows), {
          reply_markup: keyboard,
        }),
      );
    } catch (error) {
      this.logger.warn(`quiz ${rid} board not sent: ${String(error)}`);
    }
    await this.releaseIfOwner(round.chatId, rid);
  }

  private async pick(locale: BotLocale): Promise<{ id: string; correct: number }[]> {
    return this.prisma.$queryRaw<{ id: string; correct: number }[]>`
      SELECT id, correct FROM blitz_questions
      WHERE active AND lang = ${locale} AND cardinality(options) = 4
      ORDER BY random() LIMIT ${QUIZ_QUESTIONS}`;
  }

  private async load(rid: string): Promise<Round | null> {
    const raw = await this.redis.get(keys.round(rid));
    if (!raw) return null;
    const round = JSON.parse(raw) as Round;
    return { ...round, locale: botLocale(round.locale) };
  }

  private async releaseIfOwner(chatId: number, rid: string): Promise<void> {
    if ((await this.redis.get(keys.active(chatId))) === rid) {
      await this.redis.del(keys.active(chatId));
    }
  }
}
