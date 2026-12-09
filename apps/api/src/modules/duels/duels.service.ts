import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { newPublicId } from '../../common/crypto';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { GameEngineService, type StartedSession } from '../game-engine/game-engine.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SettingsService } from '../settings/settings.service';
import {
  canPlay,
  duelState,
  playState,
  winnerOf,
  type DuelFacts,
  type DuelState,
  type Winner,
} from './duel-rules';

/** Games that can be played as a duel (TZ 4.4). */
export const DUEL_GAMES = ['blitz', 'word_top', 'iq'] as const;
const DUEL_TTL_MS = 7 * 86_400_000;

export interface DuelView {
  publicId: string;
  game: string;
  params: Record<string, unknown>;
  creatorName: string;
  creatorPublicId: string;
  state: DuelState;
  role: 'creator' | 'opponent' | 'visitor';
  canPlay: boolean;
  /** Only once both sides are done. */
  result: null | {
    winner: 'me' | 'them' | 'draw' | 'void';
    me: { score: number };
    them: { name: string; score: number };
  };
  rematchOf: string | null;
  /** The creator's counted score once they are done: the number a friend is asked to beat. */
  creatorScore: number | null;
}

type DuelRow = Prisma.DuelGetPayload<{
  include: {
    creator: { select: { displayName: true; publicId: true } };
    plays: { include: { session: true; user: { select: { displayName: true } } } };
  };
}>;

const include = {
  creator: { select: { displayName: true, publicId: true } },
  plays: { include: { session: true, user: { select: { displayName: true } } } },
} as const;

/** Asynchronous duels with a rematch (TZ 2.1, 4.4): same questions, played at different times. */
@Injectable()
export class DuelsService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: GameEngineService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit(): void {
    this.engine.onCompleted((sessionId) => this.onSessionCompleted(sessionId));
  }

  async create(
    userId: string,
    game: string,
    params: Record<string, unknown>,
    extra: { inviteeId?: string; rematchOfId?: string } = {},
  ): Promise<DuelView> {
    if (!(DUEL_GAMES as readonly string[]).includes(game)) {
      throw new BadRequestException({ code: 'DUEL_GAME', message: 'This game has no duels' });
    }
    await this.settings.assertGameEnabled('duel');
    const spec = await this.engine.deal(userId, game, params);
    const duel = await this.prisma.duel.create({
      data: {
        publicId: newPublicId(),
        game,
        params: params as Prisma.InputJsonObject,
        spec: spec as Prisma.InputJsonObject,
        creatorId: userId,
        inviteeId: extra.inviteeId ?? null,
        rematchOfId: extra.rematchOfId ?? null,
        expiresAt: new Date(Date.now() + DUEL_TTL_MS),
      },
      include,
    });
    return this.view(duel, userId, new Date());
  }

  /**
   * A duel out of a round the person has just finished (IQ, BLITZ, SO‘Z TOP): the same items, and that
   * finished session is the creator's own play, so nobody sits the test twice to send a challenge.
   */
  async createFromSession(
    userId: string,
    sessionId: string,
    params: Record<string, unknown> = {},
  ): Promise<DuelView> {
    await this.settings.assertGameEnabled('duel');
    const session = await this.prisma.gameSession.findUnique({ where: { id: sessionId } });
    const bad = () =>
      new BadRequestException({ code: 'DUEL_GAME', message: 'This play cannot start a duel' });
    if (
      !session ||
      session.userId !== userId ||
      session.status !== 'completed' ||
      session.suspicious
    ) {
      throw bad();
    }
    if (!(DUEL_GAMES as readonly string[]).includes(session.game)) throw bad();
    const spec = this.engine.fixedSpecOf(session.game, session.privateState);
    if (!spec) throw bad();
    const existing = await this.prisma.duelPlay.findUnique({
      where: { sessionId },
      include: { duel: { include } },
    });
    if (existing) return this.view(existing.duel, userId, new Date());
    const duel = await this.prisma.duel.create({
      data: {
        publicId: newPublicId(),
        game: session.game,
        params: pickParams(params) as Prisma.InputJsonObject,
        spec: spec as Prisma.InputJsonObject,
        creatorId: userId,
        expiresAt: new Date(Date.now() + DUEL_TTL_MS),
        plays: { create: { userId, sessionId } },
      },
      include,
    });
    return this.view(duel, userId, new Date());
  }

  async get(publicId: string, viewerId: string | undefined): Promise<DuelView> {
    return this.view(await this.load(publicId), viewerId, new Date());
  }

  /** Opens the player's one session on the duel's pinned questions. */
  async play(
    userId: string,
    publicId: string,
  ): Promise<{ session: StartedSession; duel: DuelView }> {
    await this.settings.assertGameEnabled('duel');
    const now = new Date();
    const playId = await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM duels WHERE public_id = ${publicId} FOR UPDATE`;
      if (rows.length === 0) throw notFound();
      const duel = await tx.duel.findUniqueOrThrow({ where: { id: rows[0]!.id }, include });
      if (duel.plays.some((p) => p.userId === userId)) {
        throw new ConflictException({
          code: 'ALREADY_PLAYED',
          message: 'You have already played this duel',
        });
      }
      if (duel.inviteeId && duel.inviteeId !== userId && duel.creatorId !== userId) {
        throw new ForbiddenException({ code: 'DUEL_PRIVATE', message: 'This duel is not for you' });
      }
      const facts = this.facts(duel, now);
      if (!canPlay(facts, userId, now)) {
        const state = duelState(facts, userId, now);
        throw new ConflictException({
          code:
            state === 'expired'
              ? 'DUEL_EXPIRED'
              : state === 'waiting_for_creator'
                ? 'DUEL_NOT_READY'
                : 'DUEL_TAKEN',
          message: 'You cannot play this duel',
        });
      }
      return (await tx.duelPlay.create({ data: { duelId: duel.id, userId } })).id;
    });

    const duel = await this.load(publicId);
    try {
      const session = await this.engine.start(
        userId,
        duel.game,
        duel.params as Record<string, unknown>,
        now,
        duel.spec as Record<string, unknown>,
      );
      await this.prisma.duelPlay.update({
        where: { id: playId },
        data: { sessionId: session.sessionId },
      });
      return { session, duel: this.view(await this.load(publicId), userId, now) };
    } catch (error) {
      // The game could not start (switched off, daily limit): the place is given back.
      await this.prisma.duelPlay.delete({ where: { id: playId } }).catch(() => undefined);
      throw error;
    }
  }

  /** A fresh round of the same game for the same two people; the other side is told. */
  async rematch(userId: string, publicId: string): Promise<DuelView> {
    const duel = await this.load(publicId);
    const now = new Date();
    const mine = duel.plays.some((p) => p.userId === userId);
    const state = duelState(this.facts(duel, now), userId, now);
    if (!mine || state !== 'finished') {
      throw new ConflictException({
        code: 'REMATCH_NOT_ALLOWED',
        message: 'A rematch is possible after both players are done',
      });
    }
    const otherId = duel.plays.find((p) => p.userId !== userId)!.userId;
    const created = await this.create(userId, duel.game, duel.params as Record<string, unknown>, {
      inviteeId: otherId,
      rematchOfId: duel.id,
    });
    await this.notifications.notify(otherId, 'duel_rematch', {
      duelId: created.publicId,
      from: (await this.prisma.user.findUniqueOrThrow({ where: { id: userId } })).displayName,
    });
    return created;
  }

  async mine(userId: string): Promise<{ publicId: string; game: string; state: DuelState }[]> {
    const rows = await this.prisma.duel.findMany({
      where: { OR: [{ creatorId: userId }, { plays: { some: { userId } } }] },
      orderBy: { createdAt: 'desc' },
      take: 20,
      include,
    });
    const now = new Date();
    return rows.map((d) => ({
      publicId: d.publicId,
      game: d.game,
      state: duelState(this.facts(d, now), userId, now),
    }));
  }

  /** Engine listener: when the second player finishes, the creator hears the result. */
  private async onSessionCompleted(sessionId: string): Promise<void> {
    const play = await this.prisma.duelPlay.findUnique({ where: { sessionId } });
    if (!play) return;
    const duel = await this.prisma.duel.findUniqueOrThrow({ where: { id: play.duelId }, include });
    if (play.userId === duel.creatorId) return;
    const facts = this.facts(duel, new Date());
    if (winnerOf(facts) === null) return;
    await this.notifications.notify(duel.creatorId, 'duel_result', {
      duelId: duel.publicId,
      opponent: duel.plays.find((p) => p.userId === play.userId)?.user.displayName ?? '',
    });
  }

  private async load(publicId: string): Promise<DuelRow> {
    const duel = await this.prisma.duel.findUnique({ where: { publicId }, include });
    if (!duel) throw notFound();
    return duel;
  }

  private facts(duel: DuelRow, now: Date): DuelFacts {
    return {
      creatorId: duel.creatorId,
      inviteeId: duel.inviteeId,
      expiresAt: duel.expiresAt,
      plays: duel.plays.map((p) => ({
        userId: p.userId,
        state: playState(p.session, now),
        score: p.session?.score ?? 0,
        suspicious: p.session?.suspicious ?? false,
      })),
    };
  }

  private view(duel: DuelRow, viewerId: string | undefined, now: Date): DuelView {
    const facts = this.facts(duel, now);
    const role =
      viewerId === duel.creatorId
        ? 'creator'
        : duel.plays.some((p) => p.userId === viewerId)
          ? 'opponent'
          : 'visitor';
    const winner: Winner | null = role === 'visitor' ? null : winnerOf(facts);
    let result: DuelView['result'] = null;
    if (winner && viewerId) {
      const me = facts.plays.find((p) => p.userId === viewerId)!;
      const themRow = duel.plays.find((p) => p.userId !== viewerId)!;
      const them = facts.plays.find((p) => p.userId === themRow.userId)!;
      const mapped =
        winner === 'draw' || winner === 'void'
          ? winner
          : (winner === 'creator') === (viewerId === duel.creatorId)
            ? 'me'
            : 'them';
      result = {
        winner: mapped,
        me: { score: me.score },
        them: { name: themRow.user.displayName, score: them.score },
      };
    }
    const { mode, category, lang, from, to } = duel.params as Record<string, unknown>;
    return {
      publicId: duel.publicId,
      game: duel.game,
      params: { mode, category, lang, from, to },
      creatorName: duel.creator.displayName,
      creatorPublicId: duel.creator.publicId,
      state: duelState(facts, viewerId, now),
      role,
      canPlay: canPlay(facts, viewerId, now),
      result,
      rematchOf: duel.rematchOfId,
      creatorScore: (() => {
        const c = facts.plays.find((p) => p.userId === duel.creatorId);
        return c && c.state === 'done' && !c.suspicious ? c.score : null;
      })(),
    };
  }
}

/** Only the start settings a duel may carry, as plain values (the rest of the body is ignored). */
function pickParams(params: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of ['mode', 'category', 'lang', 'level', 'from', 'to']) {
    const v = params[key];
    if (typeof v === 'string' && v.length <= 32) out[key] = v;
  }
  return out;
}

function notFound(): NotFoundException {
  return new NotFoundException({ code: 'DUEL_NOT_FOUND', message: 'Duel not found' });
}
