import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { GrammyError, InlineKeyboard } from 'grammy';
import { newPublicId } from '../../common/crypto';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { botLocale, botText, type BotLocale } from '../bot/bot.messages';
import { miniAppLink } from '../bot/bot-links';
import { BotService } from '../bot/bot.service';
import { contentHash, editDue } from '../channel-posts/channel-post-rules';
import { GameEngineService, type StartedSession } from '../game-engine/game-engine.service';
import { SettingsService } from '../settings/settings.service';
import {
  type CardState,
  defaultParams,
  parseChallengeArgs,
  rank,
  renderCard,
  MAX_ATTEMPTS,
  TOP_SHOWN,
} from './group-challenge-rules';

const BATCH = 20;

export type StartOutcome =
  { ok: true; publicId: string } | { ok: false; reason: 'usage' | 'need_app' | 'busy' | 'failed' };

export interface ChallengeView {
  publicId: string;
  game: string;
  chatTitle: string | null;
  status: string;
  endsAt: string;
  players: number;
  top: { rank: number; name: string; score: number; isMe: boolean }[];
  me: { state: 'none' | 'playing' | 'done'; score: number | null; attemptsLeft: number };
  canPlay: boolean;
}

const include = {
  members: {
    include: {
      attempts: { include: { session: true }, orderBy: { createdAt: 'asc' as const } },
      user: { select: { displayName: true } },
    },
  },
} as const;
type Row = Prisma.GroupChallengeGetPayload<{ include: typeof include }>;

/** The member's best completed, non-suspicious attempt. */
function bestAttempt(m: Row['members'][number]) {
  const done = m.attempts
    .map((a) => a.session)
    .filter((x) => x.status === 'completed' && !x.suspicious);
  const top = done.sort((x, y) => (y.score ?? 0) - (x.score ?? 0))[0];
  return top ? { score: top.score ?? 0, completedAt: top.completedAt } : undefined;
}

/** Group challenge (TZ 4.5): one card per group, the same questions for everybody, a live top 10. */
@Injectable()
export class GroupChallengesService {
  private readonly logger = new Logger(GroupChallengesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly bots: BotService,
    private readonly engine: GameEngineService,
    private readonly settings: SettingsService,
  ) {}

  /** `/challenge` in a group. The sender must already be a Davra player (their account owns the round). */
  async startFromChat(input: {
    chatId: number;
    chatTitle: string | null;
    telegramId: number;
    languageCode?: string;
    args: string;
  }): Promise<StartOutcome> {
    const parsed = parseChallengeArgs(input.args);
    if (!parsed) return { ok: false, reason: 'usage' };
    const identity = await this.prisma.telegramIdentity.findUnique({
      where: { telegramId: BigInt(input.telegramId) },
      select: { user: { select: { id: true, status: true, lang: true } } },
    });
    if (!identity || identity.user.status !== 'active') return { ok: false, reason: 'need_app' };
    const creator = identity.user;

    const chatId = BigInt(input.chatId);
    const running = await this.prisma.groupChallenge.findFirst({
      where: { chatId, status: 'active', endsAt: { gt: new Date() } },
    });
    if (running) return { ok: false, reason: 'busy' };
    // A challenge past its deadline that the worker has not closed yet is closed first.
    await this.prisma.groupChallenge.updateMany({
      where: { chatId, status: 'active', endsAt: { lte: new Date() } },
      data: { status: 'finished', finishedAt: new Date() },
    });

    const lang = botLocale(input.languageCode ?? creator.lang);
    const params = defaultParams(parsed.game, lang);
    let spec: Record<string, unknown>;
    try {
      await this.settings.assertGameEnabled('group_challenge');
      spec = await this.engine.deal(creator.id, parsed.game, params);
    } catch (error) {
      this.logger.warn(`challenge deal failed: ${String(error)}`);
      return { ok: false, reason: 'failed' };
    }
    const now = new Date();
    let row;
    try {
      row = await this.prisma.groupChallenge.create({
        data: {
          publicId: newPublicId(),
          chatId,
          chatTitle: input.chatTitle,
          creatorId: creator.id,
          game: parsed.game,
          params: params as Prisma.InputJsonObject,
          spec: spec as Prisma.InputJsonObject,
          lang,
          startsAt: now,
          endsAt: new Date(now.getTime() + parsed.hours * 3_600_000),
        },
        include,
      });
    } catch {
      // The one-active-per-chat index caught a parallel /challenge.
      return { ok: false, reason: 'busy' };
    }

    const text = renderCard(lang, this.state(row), false);
    try {
      const sent = await this.bots.bot.api.sendMessage(input.chatId, text, {
        reply_markup: this.playButton(lang, row.publicId),
        link_preview_options: { is_disabled: true },
      });
      await this.prisma.groupChallenge.update({
        where: { id: row.id },
        data: {
          messageId: sent.message_id,
          contentHash: contentHash(text),
          lastEditedAt: now,
          lastCheckedAt: now,
        },
      });
    } catch (error) {
      this.logger.warn(`challenge card failed: ${String(error)}`);
      await this.prisma.groupChallenge.update({
        where: { id: row.id },
        data: { status: 'cancelled', finishedAt: now },
      });
      return { ok: false, reason: 'failed' };
    }
    return { ok: true, publicId: row.publicId };
  }

  async get(publicId: string, viewerId: string | undefined): Promise<ChallengeView> {
    return this.view(await this.load(publicId), viewerId, new Date());
  }

  /** One more play on the pinned questions (up to MAX_ATTEMPTS; the best score counts). */
  async play(
    userId: string,
    publicId: string,
  ): Promise<{ session: StartedSession; challenge: ChallengeView }> {
    await this.settings.assertGameEnabled('group_challenge');
    const now = new Date();
    const challenge = await this.load(publicId);
    if (challenge.status !== 'active' || challenge.endsAt <= now) {
      throw new ConflictException({ code: 'CHALLENGE_ENDED', message: 'This challenge is over' });
    }
    const where = { challengeId_userId: { challengeId: challenge.id, userId } };
    const member = await this.prisma.groupChallengeMember.upsert({
      where,
      create: { challengeId: challenge.id, userId },
      update: {},
      include: { attempts: { include: { session: true } } },
    });
    if (member.attempts.some((a) => a.session.status === 'started')) {
      throw new ConflictException({
        code: 'ALREADY_PLAYED',
        message: 'Finish your current attempt first',
      });
    }
    if (member.attempts.length >= MAX_ATTEMPTS) {
      throw new ConflictException({
        code: 'NO_ATTEMPTS_LEFT',
        message: 'You have used all attempts of this challenge',
      });
    }
    try {
      const session = await this.engine.start(
        userId,
        challenge.game,
        challenge.params as Record<string, unknown>,
        now,
        challenge.spec as Record<string, unknown>,
      );
      await this.prisma.groupChallengeAttempt.create({
        data: { memberId: member.id, sessionId: session.sessionId },
      });
      return { session, challenge: await this.get(publicId, userId) };
    } catch (error) {
      // The game could not start (switched off, daily limit): a first-time member is not counted.
      if (member.attempts.length === 0) {
        await this.prisma.groupChallengeMember
          .delete({ where: { id: member.id } })
          .catch(() => undefined);
      }
      throw error;
    }
  }

  /**
   * Worker tick: edits live cards whose top 10 changed (at most once per 30 s each, a 429 ends the
   * run) and closes finished challenges with a final message and a next-challenge suggestion.
   */
  async refresh(now = new Date()): Promise<{ edited: number; finished: number }> {
    let edited = 0;
    let finished = 0;
    const due = await this.prisma.groupChallenge.findMany({
      where: { status: 'active' },
      orderBy: [{ lastCheckedAt: { sort: 'asc', nulls: 'first' } }],
      take: BATCH,
      include,
    });
    for (const row of due) {
      const locale = botLocale(row.lang);
      const ended = row.endsAt <= now;
      const text = renderCard(locale, this.state(row), ended);
      try {
        if (ended) {
          // The status flips first: a second worker run cannot send the final message twice.
          const closed = await this.prisma.groupChallenge.updateMany({
            where: { id: row.id, status: 'active' },
            data: { status: 'finished', finishedAt: now, contentHash: contentHash(text) },
          });
          if (closed.count === 0) continue;
          finished++;
          if (row.messageId) {
            await this.bots.bot.api
              .editMessageText(Number(row.chatId), row.messageId, text, {
                link_preview_options: { is_disabled: true },
              })
              .catch((e: unknown) => this.logger.warn(`final edit failed: ${String(e)}`));
          }
          await this.bots.bot.api.sendMessage(
            Number(row.chatId),
            `${text}\n\n${botText(locale, 'groupChallengeNext')}`,
            { link_preview_options: { is_disabled: true } },
          );
          continue;
        }
        const hash = contentHash(text);
        if (!row.messageId || !editDue(hash, row.contentHash, row.lastEditedAt, now)) {
          await this.prisma.groupChallenge.update({
            where: { id: row.id },
            data: { lastCheckedAt: now },
          });
          continue;
        }
        await this.bots.bot.api.editMessageText(Number(row.chatId), row.messageId, text, {
          reply_markup: this.playButton(locale, row.publicId),
          link_preview_options: { is_disabled: true },
        });
        await this.prisma.groupChallenge.update({
          where: { id: row.id },
          data: { contentHash: hash, lastEditedAt: now, lastCheckedAt: now },
        });
        edited++;
      } catch (error) {
        if (error instanceof GrammyError && error.error_code === 429) break;
        const description = error instanceof GrammyError ? error.description : String(error);
        if (/message is not modified/i.test(description)) {
          await this.prisma.groupChallenge.update({
            where: { id: row.id },
            data: { lastCheckedAt: now },
          });
          continue;
        }
        // Bot removed or message deleted: nothing more can be shown there.
        this.logger.warn(`challenge ${row.publicId} card failed: ${description}`);
        await this.prisma.groupChallenge.update({
          where: { id: row.id },
          data: { status: 'cancelled', finishedAt: now },
        });
      }
    }
    return { edited, finished };
  }

  private playButton(locale: BotLocale, publicId: string): InlineKeyboard {
    // Groups cannot carry web_app buttons: the link goes through the bot, which answers with one.
    return new InlineKeyboard().url(
      botText(locale, 'groupChallengePlay'),
      miniAppLink(this.bots.links, { kind: 'group_challenge', objectId: publicId, src: 'group' }),
    );
  }

  private async load(publicId: string): Promise<Row> {
    const row = await this.prisma.groupChallenge.findUnique({ where: { publicId }, include });
    if (!row) {
      throw new NotFoundException({ code: 'CHALLENGE_NOT_FOUND', message: 'Challenge not found' });
    }
    return row;
  }

  private ranked(row: Row) {
    return rank(
      row.members.flatMap((m) => {
        const best = bestAttempt(m);
        return best
          ? [
              {
                userId: m.userId,
                name: m.user.displayName,
                score: best.score,
                at: best.completedAt ?? m.createdAt,
              },
            ]
          : [];
      }),
    );
  }

  private state(row: Row): CardState {
    return {
      game: row.game,
      endsAt: row.endsAt,
      players: row.members.length,
      top: this.ranked(row)
        .slice(0, TOP_SHOWN)
        .map((e) => ({ name: e.name, score: e.score })),
    };
  }

  private view(row: Row, viewerId: string | undefined, now: Date): ChallengeView {
    const ranked = this.ranked(row);
    const mine = row.members.find((m) => m.userId === viewerId);
    const best = mine ? bestAttempt(mine) : undefined;
    const playing = Boolean(mine?.attempts.some((a) => a.session.status === 'started'));
    const used = mine?.attempts.length ?? 0;
    const open = row.status === 'active' && row.endsAt > now;
    return {
      publicId: row.publicId,
      game: row.game,
      chatTitle: row.chatTitle,
      status: row.status === 'active' && !open ? 'finished' : row.status,
      endsAt: row.endsAt.toISOString(),
      players: row.members.length,
      top: ranked.slice(0, TOP_SHOWN).map((e, i) => ({
        rank: i + 1,
        name: e.name,
        score: e.score,
        isMe: e.userId === viewerId,
      })),
      me: {
        state: !mine ? 'none' : playing ? 'playing' : best ? 'done' : 'playing',
        score: best ? best.score : null,
        attemptsLeft: Math.max(0, MAX_ATTEMPTS - used),
      },
      canPlay: Boolean(viewerId) && open && !playing && used < MAX_ATTEMPTS,
    };
  }
}
