import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { GameEngineService, type StartedSession } from '../game-engine/game-engine.service';
import { SettingsService } from '../settings/settings.service';
import {
  COUNTDOWN_SEC,
  IDLE_CLOSE_MS,
  newRoomCode,
  phaseOf,
  type RoomPhase,
  ROOM_GAMES,
  roundOver,
} from './room-rules';
import { RoomsGateway } from './rooms.gateway';

export interface RoomView {
  code: string;
  game: string;
  phase: RoomPhase;
  startsAt: string | null;
  maxPlayers: number;
  ownerPublicId: string;
  members: {
    publicId: string;
    name: string;
    state: 'waiting' | 'playing' | 'done';
    score: number | null;
  }[];
  leaderboard: { rank: number; publicId: string; name: string; score: number }[];
  me: { isMember: boolean; isOwner: boolean; hasPlayed: boolean };
  canStart: boolean;
}

const include = {
  owner: { select: { publicId: true } },
  members: {
    where: {},
    orderBy: { joinedAt: 'asc' },
    include: { session: true, user: { select: { displayName: true, publicId: true } } },
  },
} as const;
type Row = Prisma.RoomGetPayload<{ include: typeof include }>;

/** DAVRA live room (TZ 4.6): lobby, countdown, one synchronised round, live leaderboard, idle close. */
@Injectable()
export class RoomsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RoomsService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly engine: GameEngineService,
    private readonly settings: SettingsService,
    private readonly gateway: RoomsGateway,
  ) {}

  onModuleInit(): void {
    this.engine.onCompleted((sessionId) => this.onSessionCompleted(sessionId));
    // Idle close and round end need no queue: idempotent updates, and the adapter fans events out.
    if (process.env.NODE_ENV !== 'test') {
      this.timer = setInterval(
        () => void this.tick().catch((e) => this.logger.warn(String(e))),
        60_000,
      );
      this.timer.unref();
    }
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async create(userId: string, game: string, params: Record<string, unknown>): Promise<RoomView> {
    if (!(ROOM_GAMES as readonly string[]).includes(game)) {
      throw new BadRequestException({ code: 'ROOM_GAME', message: 'This game has no rooms' });
    }
    await this.settings.assertGameEnabled('live_room');
    const spec = await this.engine.deal(userId, game, params);
    const maxPlayers = await this.settings.get('rooms.max_players');
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const room = await this.prisma.room.create({
          data: {
            code: newRoomCode(),
            ownerId: userId,
            game,
            params: params as Prisma.InputJsonObject,
            spec: spec as Prisma.InputJsonObject,
            maxPlayers,
            members: { create: { userId } },
          },
          include,
        });
        return this.view(room, userId, new Date());
      } catch (error) {
        if (attempt === 4) throw error; // five code collisions in a row: not a coincidence
      }
    }
    throw new Error('unreachable');
  }

  async get(code: string, viewerId: string | undefined): Promise<RoomView> {
    return this.view(await this.load(code), viewerId, new Date());
  }

  /** Join, or come back after leaving or a lost connection. */
  async join(userId: string, code: string): Promise<RoomView> {
    await this.settings.assertGameEnabled('live_room');
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        { id: string }[]
      >`SELECT id FROM rooms WHERE code = ${code} FOR UPDATE`;
      if (rows.length === 0) throw notFound();
      const room = await tx.room.findUniqueOrThrow({
        where: { id: rows[0]!.id },
        include: { members: true },
      });
      if (room.state === 'closed') {
        throw new ConflictException({ code: 'ROOM_CLOSED', message: 'This room is closed' });
      }
      const seat = room.members.find((m) => m.userId === userId);
      if (seat) {
        if (seat.leftAt)
          await tx.roomMember.update({ where: { id: seat.id }, data: { leftAt: null } });
      } else {
        if (room.state !== 'lobby') {
          throw new ConflictException({
            code: 'ROOM_STARTED',
            message: 'The game has already started',
          });
        }
        if (room.members.filter((m) => !m.leftAt).length >= room.maxPlayers) {
          throw new ConflictException({ code: 'ROOM_FULL', message: 'The room is full' });
        }
        await tx.roomMember.create({ data: { roomId: room.id, userId } });
      }
      await tx.room.update({ where: { id: room.id }, data: { lastActivityAt: now } });
    });
    return this.publish(code, userId);
  }

  async leave(userId: string, code: string): Promise<RoomView> {
    const room = await this.load(code);
    const seat = room.members.find((m) => m.userId === userId);
    if (!seat) throw notFound();
    if (room.state === 'lobby') await this.prisma.roomMember.delete({ where: { id: seat.id } });
    else
      await this.prisma.roomMember.update({ where: { id: seat.id }, data: { leftAt: new Date() } });

    const rest = room.members.filter((m) => m.userId !== userId && !m.leftAt);
    if (room.ownerId === userId && room.state === 'lobby') {
      if (rest.length === 0) {
        await this.prisma.room.update({ where: { id: room.id }, data: { state: 'closed' } });
      } else {
        await this.prisma.room.update({
          where: { id: room.id },
          data: { ownerId: rest[0]!.userId },
        });
      }
    }
    await this.touch(room.id);
    await this.publish(code, undefined);
    return this.get(code, userId);
  }

  /** Owner presses Start: everyone gets the same start moment a few seconds ahead. */
  async start(userId: string, code: string): Promise<RoomView> {
    const now = new Date();
    const room = await this.load(code);
    if (room.ownerId !== userId) {
      throw new ForbiddenException({ code: 'ROOM_NOT_OWNER', message: 'Only the owner can start' });
    }
    if (room.state !== 'lobby') {
      throw new ConflictException({
        code: 'ROOM_STARTED',
        message: 'The game has already started',
      });
    }
    if (room.members.filter((m) => !m.leftAt).length < 2) {
      throw new ConflictException({
        code: 'ROOM_TOO_SMALL',
        message: 'At least two players are needed',
      });
    }
    const updated = await this.prisma.room.updateMany({
      where: { id: room.id, state: 'lobby' },
      data: {
        state: 'running',
        startsAt: new Date(now.getTime() + COUNTDOWN_SEC * 1000),
        lastActivityAt: now,
      },
    });
    if (updated.count === 0) {
      throw new ConflictException({
        code: 'ROOM_STARTED',
        message: 'The game has already started',
      });
    }
    return this.publish(code, userId);
  }

  /** The member's one play, on the room's pinned questions, only once the countdown is over. */
  async play(userId: string, code: string): Promise<{ session: StartedSession; room: RoomView }> {
    await this.settings.assertGameEnabled('live_room');
    const now = new Date();
    const room = await this.load(code);
    const seat = room.members.find((m) => m.userId === userId && !m.leftAt);
    if (!seat) throw notFound();
    if (room.state !== 'running' || !room.startsAt) {
      throw new ConflictException({
        code: 'ROOM_NOT_RUNNING',
        message: 'The game has not started',
      });
    }
    if (now.getTime() < room.startsAt.getTime() - 500) {
      throw new ConflictException({ code: 'ROOM_COUNTDOWN', message: 'Wait for the countdown' });
    }
    if (seat.sessionId) {
      throw new ConflictException({ code: 'ALREADY_PLAYED', message: 'You have already played' });
    }
    const session = await this.engine.start(
      userId,
      room.game,
      room.params as Record<string, unknown>,
      now,
      room.spec as Record<string, unknown>,
    );
    // Only a seat without a session can take one, so two parallel taps cannot both play.
    const taken = await this.prisma.roomMember.updateMany({
      where: { id: seat.id, sessionId: null },
      data: { sessionId: session.sessionId },
    });
    if (taken.count === 0) {
      throw new ConflictException({ code: 'ALREADY_PLAYED', message: 'You have already played' });
    }
    await this.touch(room.id);
    return { session, room: await this.publish(code, userId) };
  }

  /** Idle rooms close after 2 hours; finished rounds are marked. Safe to run on every instance. */
  async tick(now = new Date()): Promise<{ closed: number; finished: number }> {
    const idle = await this.prisma.room.findMany({
      where: {
        state: { not: 'closed' },
        lastActivityAt: { lt: new Date(now.getTime() - IDLE_CLOSE_MS) },
      },
      select: { code: true, id: true },
    });
    for (const r of idle) {
      await this.prisma.room.updateMany({
        where: { id: r.id, state: { not: 'closed' } },
        data: { state: 'closed' },
      });
      await this.publish(r.code, undefined);
    }
    let finished = 0;
    const running = await this.prisma.room.findMany({ where: { state: 'running' }, include });
    for (const room of running) {
      if (await this.finishIfOver(room, now)) finished++;
    }
    return { closed: idle.length, finished };
  }

  private async onSessionCompleted(sessionId: string): Promise<void> {
    const seat = await this.prisma.roomMember.findUnique({
      where: { sessionId },
      include: { room: true },
    });
    if (!seat) return;
    await this.touch(seat.roomId);
    const room = await this.load(seat.room.code);
    if (!(await this.finishIfOver(room, new Date()))) await this.publish(room.code, undefined);
  }

  private async finishIfOver(room: Row, now: Date): Promise<boolean> {
    if (room.state !== 'running') return false;
    const over = roundOver(
      room,
      room.members.map((m) => ({ left: Boolean(m.leftAt), session: m.session })),
      now,
    );
    if (!over) return false;
    const done = await this.prisma.room.updateMany({
      where: { id: room.id, state: 'running' },
      data: { state: 'finished', finishedAt: now },
    });
    if (done.count === 0) return false;
    await this.publish(room.code, undefined);
    return true;
  }

  private touch(roomId: string): Promise<unknown> {
    return this.prisma.room.update({ where: { id: roomId }, data: { lastActivityAt: new Date() } });
  }

  /** Pushes the public snapshot to everybody in the room and returns it for the caller. */
  private async publish(code: string, viewerId: string | undefined): Promise<RoomView> {
    const room = await this.load(code);
    const now = new Date();
    this.gateway.publish(code, this.view(room, undefined, now));
    return this.view(room, viewerId, now);
  }

  private async load(code: string): Promise<Row> {
    const room = await this.prisma.room.findUnique({ where: { code }, include });
    if (!room) throw notFound();
    return room;
  }

  private view(room: Row, viewerId: string | undefined, now: Date): RoomView {
    const phase = phaseOf(room, now);
    const present = room.members.filter((m) => !m.leftAt);
    const rows = present.map((m) => {
      const done = m.session?.status === 'completed' && !m.session.suspicious;
      return {
        userId: m.userId,
        publicId: m.user.publicId,
        name: m.user.displayName,
        state: (done ? 'done' : m.sessionId ? 'playing' : 'waiting') as
          'waiting' | 'playing' | 'done',
        score: done ? (m.session?.score ?? 0) : null,
        at: m.session?.completedAt ?? m.joinedAt,
      };
    });
    const leaderboard = rows
      .filter((r) => r.score !== null)
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || a.at.getTime() - b.at.getTime())
      .map((r, i) => ({ rank: i + 1, publicId: r.publicId, name: r.name, score: r.score ?? 0 }));
    const mine = room.members.find((m) => m.userId === viewerId && !m.leftAt);
    return {
      code: room.code,
      game: room.game,
      phase,
      startsAt: room.startsAt?.toISOString() ?? null,
      maxPlayers: room.maxPlayers,
      ownerPublicId: room.owner.publicId,
      members: rows.map(({ publicId, name, state, score }) => ({ publicId, name, state, score })),
      leaderboard,
      me: {
        isMember: Boolean(mine),
        isOwner: viewerId === room.ownerId,
        hasPlayed: Boolean(mine?.sessionId),
      },
      canStart: viewerId === room.ownerId && room.state === 'lobby' && present.length >= 2,
    };
  }
}

function notFound(): NotFoundException {
  return new NotFoundException({ code: 'ROOM_NOT_FOUND', message: 'Room not found' });
}
