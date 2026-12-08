import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { LOCALES } from '@davra/shared';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { GameEngineService, type StartedSession } from '../game-engine/game-engine.service';
import {
  DAILY_BLITZ_QUESTIONS,
  DAILY_GAMES,
  dayKey,
  wordTopCandidates,
  type DailyGame,
} from './daily-rules';

type Item = { params: Record<string, unknown>; spec: Record<string, unknown> };
type Items = Partial<Record<DailyGame, Item>>;

export type PartStatus = 'todo' | 'playing' | 'done' | 'missed';

export interface DailyView {
  day: string;
  lang: string;
  parts: { game: DailyGame; status: PartStatus; score: number | null }[];
  /** Today's best people (public names only), non-suspicious plays, both parts added up. */
  leaderboard: { rank: number; name: string; score: number }[];
  /** The viewer's own place, or null before any finished part. */
  me: { rank: number; score: number } | null;
}

/** The daily challenge (TZ 2.3): the same 5 BLITZ questions and one SO'Z TOP puzzle for everybody. */
@Injectable()
export class DailyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: GameEngineService,
  ) {}

  private assertLang(lang: string): void {
    if (!(LOCALES as readonly string[]).includes(lang)) {
      throw new BadRequestException({ code: 'DAILY_LANG', message: 'Unknown language' });
    }
  }

  /** Today's content, dealt on the first request of the day and then fixed for everyone. */
  private async challenge(userId: string, lang: string, now: Date) {
    const day = new Date(`${dayKey(now)}T00:00:00Z`);
    const found = await this.prisma.dailyChallenge.findUnique({
      where: { day_lang: { day, lang } },
    });
    // A day dealt while content was missing is not frozen empty: it is dealt again once questions exist.
    if (found && Object.keys(found.items as Items).length > 0) return found;

    const items: Items = {};
    try {
      const params = { category: 'general', lang };
      const spec = await this.engine.deal(userId, 'blitz', params);
      const ids = (spec.questionIds as string[]).slice(0, DAILY_BLITZ_QUESTIONS);
      if (ids.length === DAILY_BLITZ_QUESTIONS)
        items.blitz = { params, spec: { questionIds: ids } };
    } catch {
      // Not enough content (or the game is off): the day simply has no BLITZ part.
    }
    for (const params of wordTopCandidates(lang)) {
      try {
        items.word_top = { params, spec: await this.engine.deal(userId, 'word_top', params) };
        break;
      } catch {
        // try the next way of making a puzzle
      }
    }
    if (found) {
      if (Object.keys(items).length === 0) return found;
      return this.prisma.dailyChallenge.update({
        where: { id: found.id },
        data: { items: items as Prisma.InputJsonObject },
      });
    }
    try {
      return await this.prisma.dailyChallenge.create({
        data: { day, lang, items: items as Prisma.InputJsonObject },
      });
    } catch {
      // Another request created it first: theirs is the day's content.
      return this.prisma.dailyChallenge.findUniqueOrThrow({ where: { day_lang: { day, lang } } });
    }
  }

  async today(userId: string, lang: string, now = new Date()): Promise<DailyView> {
    this.assertLang(lang);
    const challenge = await this.challenge(userId, lang, now);
    const items = challenge.items as Items;
    const plays = await this.prisma.dailyPlay.findMany({
      where: { challengeId: challenge.id, userId },
      include: { session: true },
    });
    const parts = DAILY_GAMES.filter((g) => items[g]).map((game) => {
      const play = plays.find((p) => p.game === game);
      const s = play?.session;
      let status: PartStatus = 'todo';
      if (play) {
        if (s?.status === 'completed') status = 'done';
        else if (s && s.expiresAt > now) status = 'playing';
        else status = 'missed';
      }
      return { game, status, score: status === 'done' ? (s?.score ?? 0) : null };
    });

    const totals = await this.prisma.$queryRaw<{ user_id: string; name: string; score: number }[]>`
      SELECT p.user_id, u.display_name AS name, SUM(s.score)::int AS score
      FROM daily_plays p
      JOIN game_sessions s ON s.id = p.session_id
      JOIN users u ON u.id = p.user_id
      WHERE p.challenge_id = ${challenge.id}::uuid AND s.status = 'completed' AND NOT s.suspicious
      GROUP BY p.user_id, u.display_name
      ORDER BY score DESC, MIN(s.completed_at) ASC`;
    const ranked = totals.map((t, i) => ({ ...t, rank: i + 1 }));
    const mine = ranked.find((r) => r.user_id === userId);
    return {
      day: dayKey(now),
      lang,
      parts,
      leaderboard: ranked.slice(0, 10).map((r) => ({ rank: r.rank, name: r.name, score: r.score })),
      me: mine ? { rank: mine.rank, score: mine.score } : null,
    };
  }

  /** Starts one part; each person gets one attempt per part, so a crash cannot be used to preview it. */
  async play(
    userId: string,
    game: string,
    lang: string,
    now = new Date(),
  ): Promise<{ session: StartedSession; view: DailyView }> {
    this.assertLang(lang);
    if (!(DAILY_GAMES as readonly string[]).includes(game)) {
      throw new BadRequestException({ code: 'DAILY_GAME', message: 'Unknown daily game' });
    }
    const challenge = await this.challenge(userId, lang, now);
    const item = (challenge.items as Items)[game as DailyGame];
    if (!item) {
      throw new ConflictException({
        code: 'DAILY_NOT_AVAILABLE',
        message: 'This part is not available today',
      });
    }
    let playId: string;
    try {
      playId = (
        await this.prisma.dailyPlay.create({ data: { challengeId: challenge.id, userId, game } })
      ).id;
    } catch {
      throw new ConflictException({
        code: 'ALREADY_PLAYED',
        message: 'You have already played this part today',
      });
    }
    try {
      const session = await this.engine.start(userId, game, item.params, now, item.spec);
      await this.prisma.dailyPlay.update({
        where: { id: playId },
        data: { sessionId: session.sessionId },
      });
      return { session, view: await this.today(userId, lang, now) };
    } catch (error) {
      // The game could not start (switched off, attempt limit): the attempt is given back.
      await this.prisma.dailyPlay.delete({ where: { id: playId } }).catch(() => undefined);
      throw error;
    }
  }
}
