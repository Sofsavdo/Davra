import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  type OnModuleInit,
} from '@nestjs/common';
import { LOCALES } from '@davra/shared';
import { Redis } from 'ioredis';
import { REDIS } from '../../redis/redis.module';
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

const TOP = 10;
/**
 * The day's board lives in a Redis sorted set (TZ 8: leaderboards in sorted sets). One member per
 * player; the score packs the day total and the tie-break: total × TIE + (TIE − 1 − seconds from
 * the challenge's start to the first finish), so a higher total and then an earlier finish rank
 * first. Totals stay far below 2^33, well inside a double's exact range.
 */
const TIE = 2 ** 20;
const BOARD_KEY_TTL_SEC = 3 * 86_400;
const boardKey = (challengeId: string) => `daily:board:${challengeId}`;
const PLACEHOLDER = '-';

export function packScore(total: number, firstMs: number, startMs: number): number {
  const offset = Math.min(TIE - 1, Math.max(0, Math.floor((firstMs - startMs) / 1000)));
  return Math.max(0, total) * TIE + (TIE - 1 - offset);
}

export const unpackTotal = (packed: number): number => Math.floor(packed / TIE);
/** Boards with fewer players than this are read live on every request. */
const LIVE_BOARD_MAX = 2000;
const BOARD_TTL_MS = 15_000;

/** One day's standings, best first: score descending, then the earlier first finish. */
interface Board {
  at: number;
  scores: Int32Array;
  times: Float64Array;
  top: DailyView['leaderboard'];
}

/** 1 + everybody ahead of (score, first finish) on the board; the viewer's own row never counts. */
export function rankIn(
  board: Pick<Board, 'scores' | 'times'>,
  score: number,
  first: number,
): number {
  let lo = 0;
  let hi = board.scores.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const ahead =
      board.scores[mid]! > score || (board.scores[mid] === score && board.times[mid]! < first);
    if (ahead) lo = mid + 1;
    else hi = mid;
  }
  return lo + 1;
}

/** A player's day total and first finish from their own parts; null before any counted finish. */
function totalOf(
  sessions: ({
    status: string;
    suspicious: boolean;
    score: number | null;
    completedAt: Date | null;
  } | null)[],
): { score: number; first: number } | null {
  const done = sessions.filter((x) => x?.status === 'completed' && !x.suspicious && x.completedAt);
  if (done.length === 0) return null;
  return {
    score: done.reduce((sum, x) => sum + (x!.score ?? 0), 0),
    first: Math.min(...done.map((x) => x!.completedAt!.getTime())),
  };
}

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
export class DailyService implements OnModuleInit {
  private readonly logger = new Logger(DailyService.name);
  private readonly boards = new Map<string, Board>();
  private readonly boardLoads = new Map<string, Promise<Board>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: GameEngineService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  onModuleInit(): void {
    this.engine.onCompleted((sessionId, userId) => this.onPartCompleted(sessionId, userId));
  }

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

    // The viewer's own total from their own parts: always current, whatever the board's age.
    const mine = totalOf(plays.map((p) => p.session));
    let standing: Pick<DailyView, 'leaderboard' | 'me'>;
    try {
      standing = await this.fromRedis(challenge, userId, mine);
    } catch (error) {
      this.logger.warn(`daily board from the database: ${(error as Error).message}`);
      const board = await this.board(challenge.id);
      standing = {
        leaderboard: board.top,
        me: mine ? { rank: rankIn(board, mine.score, mine.first), score: mine.score } : null,
      };
    }
    return { day: dayKey(now), lang, parts, ...standing };
  }

  private async fromRedis(
    challenge: { id: string; createdAt: Date },
    userId: string,
    mine: { score: number; first: number } | null,
  ): Promise<Pick<DailyView, 'leaderboard' | 'me'>> {
    const key = boardKey(challenge.id);
    if (!(await this.redis.exists(key))) await this.rebuildRedisBoard(challenge);
    // Writing the viewer's own entry heals anything the board missed (a finish during a rebuild).
    if (mine)
      await this.redis.zadd(
        key,
        packScore(mine.score, mine.first, challenge.createdAt.getTime()),
        userId,
      );
    const [rank, flat] = await Promise.all([
      mine ? this.redis.zrevrank(key, userId) : Promise.resolve(null),
      this.redis.zrevrange(key, 0, TOP - 1, 'WITHSCORES'),
    ]);
    const ids: string[] = [];
    const totals: number[] = [];
    for (let i = 0; i < flat.length; i += 2) {
      if (flat[i] === PLACEHOLDER) continue;
      ids.push(flat[i]!);
      totals.push(unpackTotal(Number(flat[i + 1])));
    }
    const names = new Map(
      (
        await this.prisma.user.findMany({
          where: { id: { in: ids } },
          select: { id: true, displayName: true },
        })
      ).map((u) => [u.id, u.displayName]),
    );
    return {
      leaderboard: ids.map((id, i) => ({
        rank: i + 1,
        name: names.get(id) ?? '',
        score: totals[i]!,
      })),
      me: mine && rank !== null ? { rank: rank + 1, score: mine.score } : null,
    };
  }

  /** Fills the board from the plays once (first view of the day, or after Redis lost it). */
  private async rebuildRedisBoard(challenge: { id: string; createdAt: Date }): Promise<void> {
    const key = boardKey(challenge.id);
    const lock = await this.redis.set(`${key}:lock`, '1', 'EX', 60, 'NX');
    if (!lock) {
      // Another instance is building it: wait a little, then let the caller fall back.
      for (let i = 0; i < 20; i++) {
        await new Promise((r) => setTimeout(r, 150));
        if (await this.redis.exists(key)) return;
      }
      throw new Error('board is being rebuilt');
    }
    try {
      const rows = await this.prisma.$queryRaw<{ user_id: string; score: number; t: Date }[]>`
        SELECT p.user_id, SUM(s.score)::int AS score, MIN(s.completed_at) AS t
        FROM daily_plays p
        JOIN game_sessions s ON s.id = p.session_id
        WHERE p.challenge_id = ${challenge.id}::uuid AND s.status = 'completed' AND NOT s.suspicious
        GROUP BY p.user_id`;
      const temp = `${key}:build`;
      const start = challenge.createdAt.getTime();
      // The placeholder (below every real score) keeps the key alive before anyone finishes.
      await this.redis.multi().del(temp).zadd(temp, -1, PLACEHOLDER).exec();
      for (let i = 0; i < rows.length; i += 1000) {
        const args = rows
          .slice(i, i + 1000)
          .flatMap((r) => [packScore(r.score, r.t.getTime(), start), r.user_id]);
        await this.redis.zadd(temp, ...args);
      }
      await this.redis.multi().rename(temp, key).expire(key, BOARD_KEY_TTL_SEC).exec();
    } finally {
      await this.redis.del(`${key}:lock`);
    }
  }

  /** Keeps the day's board current as parts finish (only once the board exists). */
  private async onPartCompleted(sessionId: string, userId: string): Promise<void> {
    const play = await this.prisma.dailyPlay.findUnique({
      where: { sessionId },
      select: { challengeId: true, challenge: { select: { createdAt: true } } },
    });
    if (!play) return;
    const key = boardKey(play.challengeId);
    if (!(await this.redis.exists(key))) return;
    const plays = await this.prisma.dailyPlay.findMany({
      where: { challengeId: play.challengeId, userId },
      include: { session: true },
    });
    const mine = totalOf(plays.map((p) => p.session));
    if (mine) {
      await this.redis.zadd(
        key,
        packScore(mine.score, mine.first, play.challenge.createdAt.getTime()),
        userId,
      );
    } else {
      await this.redis.zrem(key, userId);
    }
  }

  /**
   * Today's standings. Small boards are read live; once a day has thousands of players the
   * aggregate is shared: one query per challenge every BOARD_TTL_MS, served stale while it
   * refreshes, so a busy day never turns every page view into a scan of all plays.
   */
  private async board(challengeId: string, now = Date.now()): Promise<Board> {
    const cached = this.boards.get(challengeId);
    if (cached && (cached.scores.length < LIVE_BOARD_MAX || now - cached.at >= BOARD_TTL_MS)) {
      const refresh = this.refreshBoard(challengeId, now);
      if (cached.scores.length < LIVE_BOARD_MAX) return refresh;
      refresh.catch(() => undefined);
      return cached;
    }
    return cached ?? this.refreshBoard(challengeId, now);
  }

  private refreshBoard(challengeId: string, now: number): Promise<Board> {
    let pending = this.boardLoads.get(challengeId);
    if (!pending) {
      pending = this.loadBoard(challengeId, now).finally(() => this.boardLoads.delete(challengeId));
      this.boardLoads.set(challengeId, pending);
    }
    return pending;
  }

  private async loadBoard(challengeId: string, now: number): Promise<Board> {
    // Every player's total and first finish, best first; names only for the top ten.
    const rows = await this.prisma.$queryRaw<{ score: number; t: Date; name: string | null }[]>`
      WITH agg AS (
        SELECT p.user_id, SUM(s.score)::int AS score, MIN(s.completed_at) AS t
        FROM daily_plays p
        JOIN game_sessions s ON s.id = p.session_id
        WHERE p.challenge_id = ${challengeId}::uuid AND s.status = 'completed' AND NOT s.suspicious
        GROUP BY p.user_id
      ), ranked AS (
        SELECT user_id, score, t, row_number() OVER (ORDER BY score DESC, t ASC) AS rn FROM agg
      )
      SELECT r.score, r.t, u.display_name AS name
      FROM ranked r
      LEFT JOIN users u ON r.rn <= ${TOP} AND u.id = r.user_id
      ORDER BY r.rn`;
    const board: Board = {
      at: now,
      scores: Int32Array.from(rows, (r) => r.score),
      times: Float64Array.from(rows, (r) => r.t.getTime()),
      top: rows.slice(0, TOP).map((r, i) => ({ rank: i + 1, name: r.name ?? '', score: r.score })),
    };
    // Boards of past days are dropped as soon as a new day's board is built.
    for (const key of this.boards.keys())
      if (key !== challengeId && this.boards.size > 8) this.boards.delete(key);
    this.boards.set(challengeId, board);
    return board;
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
