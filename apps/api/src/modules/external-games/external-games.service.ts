import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { GameEngineService } from '../game-engine/game-engine.service';
import { cleanTexts, localized } from '../predictions/prediction-rules';
import {
  CODE_PATTERN,
  launchUrl,
  normalizePublicKey,
  originOf,
  playable,
  verifyCallback,
} from './external-game-rules';

export interface GameView {
  code: string;
  title: string;
  origin: string;
}

export interface UpsertInput {
  titles: unknown;
  url: string;
  publicKey: string;
  maxScore?: number;
  minDurationMs?: number;
  xpReward?: number;
  active?: boolean;
  licenseFrom?: Date | null;
  licenseUntil?: Date | null;
  adRights?: { adsAllowed?: boolean; notes?: string };
  licenseNote?: string | null;
}

/** Provider games (TZ 4.8): catalogue, sandboxed launch, signed score callback, licence records. */
@Injectable()
export class ExternalGamesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: GameEngineService,
  ) {}

  async catalogue(lang: string, now = new Date()): Promise<GameView[]> {
    const games = await this.prisma.externalGame.findMany({ orderBy: { code: 'asc' } });
    return games
      .filter((g) => playable(g, now))
      .map((g) => ({ code: g.code, title: localized(g.titles, lang), origin: g.origin }));
  }

  async start(userId: string, code: string) {
    const started = await this.engine.start(userId, 'external', { code });
    const state = started.state as { url: string; origin: string };
    return {
      sessionId: started.sessionId,
      token: started.token,
      expiresAt: started.expiresAt,
      origin: state.origin,
      launchUrl: launchUrl(state.url, started.sessionId),
    };
  }

  /** The player's own view of a session, for the page that waits for the provider's callback. */
  async sessionStatus(userId: string, sessionId: string) {
    const s = await this.prisma.gameSession.findFirst({
      where: { id: sessionId, userId, game: 'external' },
    });
    if (!s)
      throw new NotFoundException({ code: 'SESSION_NOT_FOUND', message: 'Session not found' });
    const xp = await this.prisma.xpTransaction.findUnique({
      where: { idempotencyKey: `game:${s.id}` },
    });
    return {
      status: s.status,
      score: s.score,
      suspicious: s.suspicious,
      xpGranted: xp?.amount ?? 0,
    };
  }

  /**
   * The provider's server reports a result. The signature covers game, session and score, so a
   * player cannot change either; a repeat is replayed, never paid twice (idempotent).
   */
  async callback(code: string, sessionId: string, score: number, signature: string) {
    const game = await this.prisma.externalGame.findUnique({ where: { code } });
    const session = await this.prisma.gameSession.findFirst({
      where: { id: sessionId, game: 'external' },
    });
    const sessionCode = (session?.privateState as { code?: string } | undefined)?.code;
    // One answer for "unknown game", "unknown session" and "wrong code" so nothing leaks.
    if (
      !game ||
      !session ||
      sessionCode !== code ||
      !verifyCallback(game.publicKey, code, sessionId, score, signature)
    ) {
      throw new UnauthorizedException({ code: 'CALLBACK_REJECTED', message: 'Callback rejected' });
    }
    const done = await this.engine.completeTrusted(sessionId, { score });
    return { ok: true, repeated: done.repeated };
  }

  // ---- admin ----

  async upsert(code: string, input: UpsertInput) {
    if (!CODE_PATTERN.test(code)) {
      throw new BadRequestException({ code: 'EXTERNAL_CODE', message: 'Bad game code' });
    }
    const titles = cleanTexts(input.titles);
    if (!titles) {
      throw new BadRequestException({ code: 'EXTERNAL_TEXT', message: 'Uzbek title is required' });
    }
    const origin = originOf(input.url);
    if (!origin) {
      throw new BadRequestException({ code: 'EXTERNAL_URL', message: 'Use an https page URL' });
    }
    const publicKey = normalizePublicKey(input.publicKey);
    if (!publicKey) {
      throw new BadRequestException({
        code: 'EXTERNAL_KEY',
        message: 'Use an Ed25519 public key (PEM)',
      });
    }
    const from = input.licenseFrom ?? null;
    const until = input.licenseUntil ?? null;
    if (from && until && until <= from) {
      throw new BadRequestException({
        code: 'EXTERNAL_LICENSE',
        message: 'Licence end must follow its start',
      });
    }
    const data = {
      titles,
      url: input.url,
      origin,
      publicKey,
      ...(input.maxScore !== undefined ? { maxScore: input.maxScore } : {}),
      ...(input.minDurationMs !== undefined ? { minDurationMs: input.minDurationMs } : {}),
      ...(input.xpReward !== undefined ? { xpReward: input.xpReward } : {}),
      active: input.active ?? false,
      licenseFrom: from,
      licenseUntil: until,
      adRights: (input.adRights ?? {}) as Prisma.InputJsonObject,
      licenseNote: input.licenseNote?.slice(0, 1000) ?? null,
    };
    try {
      await this.prisma.externalGame.upsert({
        where: { code },
        create: { code, ...data },
        update: data,
      });
    } catch (e) {
      if ((e as { code?: string }).code === 'P2004' || (e as { code?: string }).code === 'P2010') {
        throw new ConflictException({
          code: 'EXTERNAL_LIMITS',
          message: 'A limit is out of range',
        });
      }
      throw e;
    }
    return { code };
  }

  async adminList(now = new Date()) {
    const games = await this.prisma.externalGame.findMany({ orderBy: { code: 'asc' } });
    return games.map((g) => ({
      code: g.code,
      title: localized(g.titles, 'uz'),
      url: g.url,
      active: g.active,
      playable: playable(g, now),
      licenseFrom: g.licenseFrom?.toISOString() ?? null,
      licenseUntil: g.licenseUntil?.toISOString() ?? null,
      adRights: g.adRights,
      xpReward: g.xpReward,
    }));
  }
}
