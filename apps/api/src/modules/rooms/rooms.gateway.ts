import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { type Server, type Socket } from 'socket.io';
import { verifyJwt } from '../../common/jwt';
import { type EnvVars } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { isRoomCode, normalizeCode } from './room-rules';

const channel = (code: string) => `room:${code}`;

/**
 * Socket.IO namespace `/rooms` (TZ 4.6). It only pushes: every action (join, start, play) goes
 * through REST, and each change makes the service call `publish`, which sends a fresh public
 * snapshot to the room. A client (re)connects and sends `room:join` to get the current state,
 * which is also how a rejoin works. Redis adapter makes this work across API instances.
 */
@WebSocketGateway({
  namespace: '/rooms',
  path: '/api/socket.io',
  // The web app proxies /api to this service and Next.js drops a trailing slash with a redirect,
  // so the default `/api/socket.io/` never arrived. Without it the path is a prefix match and
  // both forms are served.
  addTrailingSlash: false,
  cors: { origin: true, credentials: true },
})
export class RoomsGateway {
  private readonly logger = new Logger(RoomsGateway.name);
  @WebSocketServer() server!: Server;

  constructor(
    private readonly config: ConfigService<EnvVars, true>,
    private readonly prisma: PrismaService,
  ) {}

  @SubscribeMessage('room:join')
  async join(
    @ConnectedSocket() socket: Socket,
    @MessageBody() body: { code?: string; token?: string },
  ): Promise<{ ok: boolean }> {
    const code = normalizeCode(String(body?.code ?? ''));
    const userId = await this.authenticate(String(body?.token ?? ''));
    if (!userId || !isRoomCode(code)) return { ok: false };
    // Only people who hold a seat may listen; looking at a room is a plain REST call.
    const seat = await this.prisma.roomMember.findFirst({
      where: { userId, room: { code } },
      select: { id: true },
    });
    if (!seat) return { ok: false };
    await socket.join(channel(code));
    return { ok: true };
  }

  /** Called by the service after every change. */
  publish(code: string, snapshot: unknown): void {
    this.server?.to(channel(code)).emit('room:state', snapshot);
  }

  private async authenticate(token: string): Promise<string | null> {
    const result = verifyJwt(token, this.config.get('JWT_SECRET', { infer: true }));
    if (!result.ok) return null;
    const session = await this.prisma.userSession.findUnique({
      where: { id: result.claims.sid },
      select: { revokedAt: true, userId: true, user: { select: { status: true } } },
    });
    if (!session || session.revokedAt || session.userId !== result.claims.sub) return null;
    if (session.user.status === 'merged' || session.user.status === 'blocked') return null;
    return session.userId;
  }
}
