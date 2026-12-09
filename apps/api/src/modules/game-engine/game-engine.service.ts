import {
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type EnvVars } from '../../config/env';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AnalyticsService } from '../analytics/analytics.service';
import { localDayStart } from '../notifications/notification-policy';
import { SettingsService } from '../settings/settings.service';
import { GameRegistry } from './game-registry';
import { signSessionToken, verifySessionToken } from './session-token';
import { XpService } from './xp.service';

/** Grace after the configured round length for network delay and slow phones. */
const GRACE_MS = 30_000;
/** Untimed games: a session lives one hour. */
const UNTIMED_TTL_MS = 3_600_000;

export interface StartedSession {
  sessionId: string;
  token: string;
  expiresAt: Date;
  state: Record<string, unknown>;
}

export interface CompletedSession {
  sessionId: string;
  score: number;
  suspicious: boolean;
  xpGranted: number;
  xpTotal: number;
  level: number;
  result: Record<string, unknown>;
  /** True when this call only replayed an earlier completion. */
  repeated: boolean;
}

/**
 * The shared game flow (TZ 4.8): user -> session + signed token -> play -> result -> server check ->
 * XP -> stored outcome. A game plugs in through `GameRegistry`; scoring and XP never trust the client.
 */
@Injectable()
export class GameEngineService {
  private readonly listeners: ((sessionId: string, userId: string) => Promise<void>)[] = [];

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: GameRegistry,
    private readonly settings: SettingsService,
    private readonly xp: XpService,
    private readonly config: ConfigService<EnvVars, true>,
    private readonly analytics: AnalyticsService,
  ) {}

  private get pepper(): string {
    return this.config.get('TOKEN_PEPPER', { infer: true });
  }

  async start(
    userId: string,
    code: string,
    params: Record<string, unknown> = {},
    now = new Date(),
    fixed?: Record<string, unknown>,
  ): Promise<StartedSession> {
    const def = this.registry.get(code);
    if (!def) {
      throw new NotFoundException({ code: 'GAME_NOT_AVAILABLE', message: 'Game not available' });
    }
    const config = await this.settings.game(def.code);
    if (!config.enabled) {
      throw new ForbiddenException({ code: 'GAME_DISABLED', message: 'This game is switched off' });
    }
    if (config.attemptLimit > 0) {
      const today = await this.prisma.gameSession.count({
        where: { userId, game: def.code, startedAt: { gte: localDayStart(now) } },
      });
      if (today >= config.attemptLimit) {
        throw new ConflictException({
          code: 'ATTEMPT_LIMIT',
          message: 'Daily attempts for this game are used up',
        });
      }
    }

    const started = await def.start({ userId, config, now, params, fixed });
    const ttl = config.durationSec > 0 ? config.durationSec * 1000 + GRACE_MS : UNTIMED_TTL_MS;
    const expiresAt = new Date(now.getTime() + ttl);
    const session = await this.prisma.gameSession.create({
      data: {
        userId,
        game: def.code,
        startedAt: now,
        expiresAt,
        privateState: started.privateState as Prisma.InputJsonObject,
      },
    });
    this.analytics.emit('game_started', { userId, props: { game: def.code } });
    return {
      sessionId: session.id,
      token: signSessionToken(this.pepper, session.id, userId, expiresAt),
      expiresAt,
      state: started.publicState,
    };
  }

  /** Deals a round without opening a session and returns what pins it for another player (duels). */
  async deal(
    userId: string,
    code: string,
    params: Record<string, unknown>,
  ): Promise<Record<string, unknown>> {
    const def = this.registry.get(code);
    if (!def?.fixedFrom) {
      throw new NotFoundException({ code: 'GAME_NOT_AVAILABLE', message: 'Game not available' });
    }
    const config = await this.settings.game(def.code);
    if (!config.enabled) {
      throw new ForbiddenException({ code: 'GAME_DISABLED', message: 'This game is switched off' });
    }
    const dealt = await def.start({ userId, config, now: new Date(), params });
    return def.fixedFrom(dealt.privateState);
  }

  /** The pinned deal of an already played session, so a duel can reuse it (the creator need not replay). */
  fixedSpecOf(code: string, privateState: unknown): Record<string, unknown> | null {
    const def = this.registry.get(code);
    return def?.fixedFrom ? def.fixedFrom(privateState as never) : null;
  }

  /** Called after a play is stored for the first time (not on replays); errors never reach the player. */
  onCompleted(listener: (sessionId: string, userId: string) => Promise<void>): void {
    this.listeners.push(listener);
  }

  async complete(
    userId: string,
    sessionId: string,
    token: string,
    submission: unknown,
    now = new Date(),
  ): Promise<CompletedSession> {
    const verified = verifySessionToken(this.pepper, token);
    if (!verified || verified.sessionId !== sessionId || verified.userId !== userId) {
      throw new UnauthorizedException({ code: 'SESSION_TOKEN_INVALID', message: 'Invalid token' });
    }
    return this.finish(userId, sessionId, submission, now, false);
  }

  /**
   * Completes a session for a trusted server-side caller whose own proof was checked already
   * (a provider's signed callback, TZ 4.8). Never expose this to a client request.
   */
  async completeTrusted(
    sessionId: string,
    submission: unknown,
    now = new Date(),
  ): Promise<CompletedSession> {
    const session = await this.prisma.gameSession.findUnique({
      where: { id: sessionId },
      select: { userId: true },
    });
    if (!session) {
      throw new NotFoundException({ code: 'SESSION_NOT_FOUND', message: 'Session not found' });
    }
    return this.finish(session.userId, sessionId, submission, now, true);
  }

  private async finish(
    userId: string,
    sessionId: string,
    submission: unknown,
    now: Date,
    trusted: boolean,
  ): Promise<CompletedSession> {
    let gameCode = '';
    // Read the game settings BEFORE the transaction: a query on another connection inside it needs a
    // second pooled connection, and under load every connection is held by a waiting transaction
    // (found with k6: completions timed out after 5 s).
    const early = await this.prisma.gameSession.findUnique({
      where: { id: sessionId },
      select: { game: true },
    });
    const earlyDef = early ? this.registry.get(early.game) : undefined;
    const earlyConfig = earlyDef ? await this.settings.game(earlyDef.code) : undefined;
    const outcome = await this.prisma.$transaction(
      async (tx): Promise<CompletedSession | 'expired'> => {
        // One completion at a time per session: a parallel duplicate waits here and then replays.
        const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM game_sessions WHERE id = ${sessionId}::uuid AND user_id = ${userId}::uuid FOR UPDATE`;
        if (locked.length === 0) {
          throw new NotFoundException({ code: 'SESSION_NOT_FOUND', message: 'Session not found' });
        }
        const session = await tx.gameSession.findUniqueOrThrow({ where: { id: sessionId } });

        if (session.status === 'completed') {
          return this.replay(tx, session);
        }
        if (session.status === 'expired' || now > session.expiresAt) {
          if (session.status === 'started') {
            await tx.gameSession.update({ where: { id: sessionId }, data: { status: 'expired' } });
          }
          // Not thrown here: an error would roll back the `expired` mark written above.
          return 'expired';
        }

        gameCode = session.game;
        const def = this.registry.get(session.game);
        if (!def) {
          throw new NotFoundException({
            code: 'GAME_NOT_AVAILABLE',
            message: 'Game not available',
          });
        }
        if (def.trustedOnly && !trusted) {
          throw new ForbiddenException({
            code: 'SESSION_SERVER_ONLY',
            message: 'This game reports its result from the provider',
          });
        }
        const config = earlyConfig ?? (await this.settings.game(def.code));
        const elapsedMs = Math.max(0, now.getTime() - session.startedAt.getTime());
        const scored = await def.score({
          privateState: session.privateState as Record<string, unknown>,
          submission,
          elapsedMs,
          config,
        });
        const flags = [...(scored.flags ?? [])];
        if (def.minDurationMs !== undefined && elapsedMs < def.minDurationMs)
          flags.push('too_fast');
        const suspicious = flags.length > 0;
        const reward = suspicious ? 0 : Math.max(0, Math.floor(scored.xp ?? config.xpReward));

        const result = scored.result ?? {};
        await tx.gameSession.update({
          where: { id: sessionId },
          data: {
            status: 'completed',
            completedAt: now,
            score: scored.score,
            durationMs: elapsedMs,
            suspicious,
            flags,
            result: result as Prisma.InputJsonObject,
          },
        });

        // A flagged or zero-reward play writes no journal row (amount 0 is not allowed).
        const summary =
          reward > 0
            ? await this.xp.grant(tx, {
                userId,
                amount: reward,
                reason: 'game_completed',
                sourceType: 'game_session',
                sourceId: sessionId,
                idempotencyKey: `game:${sessionId}`,
              })
            : await this.current(tx, userId);
        return {
          sessionId,
          score: scored.score,
          suspicious,
          xpGranted: reward,
          xpTotal: summary.xpTotal,
          level: summary.level,
          result,
          repeated: false,
        };
      },
    );
    if (outcome === 'expired') {
      throw new GoneException({ code: 'SESSION_EXPIRED', message: 'The session has expired' });
    }
    if (!outcome.repeated) {
      this.analytics.emit('game_completed', {
        userId,
        props: { game: gameCode, suspicious: outcome.suspicious },
      });
      for (const listener of this.listeners) {
        await listener(sessionId, userId).catch(() => undefined);
      }
    }
    return outcome;
  }

  private async replay(
    tx: Prisma.TransactionClient,
    session: {
      id: string;
      userId: string;
      score: number | null;
      suspicious: boolean;
      result: Prisma.JsonValue;
    },
  ): Promise<CompletedSession> {
    const journal = await tx.xpTransaction.findUnique({
      where: { idempotencyKey: `game:${session.id}` },
    });
    const summary = await this.current(tx, session.userId);
    return {
      sessionId: session.id,
      score: session.score ?? 0,
      suspicious: session.suspicious,
      xpGranted: journal?.amount ?? 0,
      xpTotal: summary.xpTotal,
      level: summary.level,
      result: (session.result ?? {}) as Record<string, unknown>,
      repeated: true,
    };
  }

  private async current(tx: Prisma.TransactionClient, userId: string) {
    const row = await tx.userLevel.findUnique({ where: { userId } });
    return { xpTotal: row?.xpTotal ?? 0, level: row?.level ?? 1 };
  }
}
