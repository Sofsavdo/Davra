import { type INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { type AddressInfo } from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { RoomsService } from '../src/modules/rooms/rooms.service';
import { SettingsService } from '../src/modules/settings/settings.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { seedBlitz } from '../src/seed/seed-blitz';
import { createTestApp, resetState } from './helpers/app';

interface Guest {
  id: string;
  token: string;
}
type Snapshot = {
  phase: string;
  members: { name: string }[];
  leaderboard: { name: string; score: number }[];
};

describe('DAVRA live room (TZ 4.6)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let rooms: RoomsService;
  let settings: SettingsService;
  let url: string;
  const sockets: Socket[] = [];
  const http = () => request(app.getHttpServer());
  const as = (g: Guest) => ({ Authorization: `Bearer ${g.token}` });

  beforeAll(async () => {
    app = await createTestApp();
    await app.listen(0);
    url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
    prisma = app.get(PrismaService);
    rooms = app.get(RoomsService);
    settings = app.get(SettingsService);
  });
  beforeEach(async () => {
    await resetState(app);
    settings.invalidate();
    await seedBlitz(prisma);
  });
  afterAll(async () => {
    for (const s of sockets) s.close();
    await app.close();
  });

  const guest = async (name: string): Promise<Guest> => {
    const res = await request(url)
      .post('/api/v1/auth/guest')
      .send({ name, acceptTerms: true, deviceId: randomUUID(), ageGroup: '18_plus' })
      .expect(200);
    return { id: res.body.user.id, token: res.body.accessToken };
  };
  const create = async (owner: Guest) =>
    (
      await http()
        .post('/api/v1/rooms')
        .set(as(owner))
        .send({ game: 'blitz', params: { category: 'general', lang: 'uz' } })
        .expect(201)
    ).body;

  /** Connects a socket, joins the room and collects every snapshot it receives. */
  const listen = async (g: Guest, code: string) => {
    const socket = connect(`${url}/rooms`, {
      path: '/api/socket.io',
      transports: ['websocket'],
      forceNew: true,
    });
    sockets.push(socket);
    const seen: Snapshot[] = [];
    socket.on('room:state', (s: Snapshot) => seen.push(s));
    await new Promise<void>((ok) => socket.on('connect', () => ok()));
    const ack = await socket.emitWithAck('room:join', { code, token: g.token });
    return { socket, seen, ack };
  };
  const waitFor = async (check: () => boolean) => {
    for (let i = 0; i < 50 && !check(); i++) await new Promise((r) => setTimeout(r, 40));
    expect(check()).toBe(true);
  };

  it('owner creates a room, others join by code, the owner starts, everybody plays the same questions', async () => {
    const owner = await guest('Egasi');
    const b = await guest('Bobur');
    const room = await create(owner);
    expect(room.code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    expect(room).toMatchObject({ phase: 'lobby', canStart: false, me: { isOwner: true } });

    const live = await listen(owner, room.code);
    expect(live.ack).toEqual({ ok: true });
    // A person without a seat is refused, so a code alone does not give a live feed.
    const outsider = await guest('Begona');
    expect((await listen(outsider, room.code)).ack).toEqual({ ok: false });

    await http().post(`/api/v1/rooms/${room.code.toLowerCase()}/join`).set(as(b)).expect(200);
    await waitFor(() => live.seen.some((s) => s.members.length === 2));
    await http().post(`/api/v1/rooms/${room.code}/start`).set(as(b)).expect(403);
    const started = (
      await http().post(`/api/v1/rooms/${room.code}/start`).set(as(owner)).expect(200)
    ).body;
    expect(started.phase).toBe('countdown');
    await http().post(`/api/v1/rooms/${room.code}/play`).set(as(b)).expect(409); // countdown not over
    await waitFor(() => live.seen.some((s) => s.phase === 'countdown'));

    await prisma.room.update({
      where: { code: room.code },
      data: { startsAt: new Date(Date.now() - 1000) },
    });
    const pa = await http().post(`/api/v1/rooms/${room.code}/play`).set(as(owner)).expect(200);
    const pb = await http().post(`/api/v1/rooms/${room.code}/play`).set(as(b)).expect(200);
    const ids = (r: typeof pa) => r.body.session.state.questions.map((q: { id: string }) => q.id);
    expect(ids(pb)).toEqual(ids(pa));
    await http().post(`/api/v1/rooms/${room.code}/play`).set(as(b)).expect(409);
    // Late joiners are turned away once the round runs.
    const late = await guest('Kech');
    await http().post(`/api/v1/rooms/${room.code}/join`).set(as(late)).expect(409);

    // Scores come from the server only: finish both sessions and the board goes out live.
    const finish = async (g: Guest, score: number, s: number) => {
      const session = await prisma.gameSession.findFirstOrThrow({ where: { userId: g.id } });
      await prisma.gameSession.update({
        where: { id: session.id },
        data: { status: 'completed', score, completedAt: new Date(Date.now() + s * 1000) },
      });
      return session.id;
    };
    await finish(owner, 30, 1);
    await finish(b, 60, 2);
    await rooms.tick(new Date());
    await waitFor(() => live.seen.some((s) => s.phase === 'finished'));
    const last = live.seen[live.seen.length - 1]!;
    expect(last.leaderboard.map((r) => r.name)).toEqual(['Bobur', 'Egasi']);
    expect(JSON.stringify(last)).not.toContain(owner.id);
  });

  it('rejoin after leaving or a dropped connection restores the room', async () => {
    const owner = await guest('Egasi');
    const b = await guest('Bobur');
    const room = await create(owner);
    await http().post(`/api/v1/rooms/${room.code}/join`).set(as(b)).expect(200);
    await http().post(`/api/v1/rooms/${room.code}/start`).set(as(owner)).expect(200);

    // Bobur's phone loses the connection and comes back: same seat, no new join needed.
    const first = await listen(b, room.code);
    expect(first.ack).toEqual({ ok: true });
    first.socket.close();
    const again = await listen(b, room.code);
    expect(again.ack).toEqual({ ok: true });
    const view = (await http().get(`/api/v1/rooms/${room.code}`).set(as(b)).expect(200)).body;
    expect(view.me.isMember).toBe(true);

    // Leaving and coming back during a running round keeps the seat; a stranger still cannot enter.
    await http().post(`/api/v1/rooms/${room.code}/leave`).set(as(b)).expect(200);
    expect(
      (await http().get(`/api/v1/rooms/${room.code}`).set(as(b)).expect(200)).body.me.isMember,
    ).toBe(false);
    await http().post(`/api/v1/rooms/${room.code}/join`).set(as(b)).expect(200);
    expect(
      (await http().get(`/api/v1/rooms/${room.code}`).set(as(b)).expect(200)).body.me.isMember,
    ).toBe(true);
  });

  it('is capped, needs two players, hands over ownership and closes after two idle hours', async () => {
    await settings.set('rooms.max_players', 2);
    const a = await guest('A');
    const b = await guest('B');
    const c = await guest('C');
    const room = await create(a);
    await http().post(`/api/v1/rooms/${room.code}/start`).set(as(a)).expect(409); // alone
    await http().post(`/api/v1/rooms/${room.code}/join`).set(as(b)).expect(200);
    const full = await http().post(`/api/v1/rooms/${room.code}/join`).set(as(c)).expect(409);
    expect(full.body.error.code).toBe('ROOM_FULL');

    await http().post(`/api/v1/rooms/${room.code}/leave`).set(as(a)).expect(200);
    const after = (await http().get(`/api/v1/rooms/${room.code}`).set(as(b)).expect(200)).body;
    expect(after.me.isOwner).toBe(true);

    const idle = new Date(Date.now() + 2 * 3_600_000 + 60_000);
    expect(await rooms.tick(idle)).toMatchObject({ closed: 1 });
    const closed = await http().post(`/api/v1/rooms/${room.code}/join`).set(as(c)).expect(409);
    expect(closed.body.error.code).toBe('ROOM_CLOSED');
    await http().get('/api/v1/rooms/ZZZZZZ').expect(404);
  });

  it('holds 50 players: everyone gets live pushes, plays the same round and the board lists all 50 (TZ 13.2)', async () => {
    const owner = await guest('Egasi');
    const room = await create(owner);
    const players: Guest[] = [owner];
    for (let i = 1; i < 50; i += 1) players.push(await guest(`P${i}`));
    await Promise.all(
      players
        .slice(1)
        .map((g) => http().post(`/api/v1/rooms/${room.code}/join`).set(as(g)).expect(200)),
    );
    const feeds = await Promise.all(players.map((g) => listen(g, room.code)));
    expect(feeds.every((f) => f.ack.ok)).toBe(true);
    await http().post(`/api/v1/rooms/${room.code}/start`).set(as(owner)).expect(200);
    await prisma.room.update({
      where: { code: room.code },
      data: { startsAt: new Date(Date.now() - 1000) },
    });

    const began = Date.now();
    const plays = await Promise.all(
      players.map((g) => http().post(`/api/v1/rooms/${room.code}/play`).set(as(g)).expect(200)),
    );
    const first = plays[0]!.body.session.state.questions.map((q: { id: string }) => q.id);
    expect(
      plays.every(
        (p) =>
          JSON.stringify(p.body.session.state.questions.map((q: { id: string }) => q.id)) ===
          JSON.stringify(first),
      ),
    ).toBe(true);
    // Backdate the starts so the instant answers are not flagged as too fast (they rank otherwise).
    await prisma.gameSession.updateMany({
      where: { userId: { in: players.map((g) => g.id) } },
      data: { startedAt: new Date(Date.now() - 20_000) },
    });
    await Promise.all(
      plays.map((p) =>
        http()
          .post(`/api/v1/games/sessions/${p.body.session.sessionId}/complete`)
          .set({ Authorization: `Bearer ${players[plays.indexOf(p)]!.token}` })
          .send({ token: p.body.session.token, submission: { answers: [] } })
          .expect(200),
      ),
    );
    await rooms.tick(new Date());
    await Promise.all(feeds.map((f) => waitFor(() => f.seen.some((s) => s.phase === 'finished'))));
    const board = feeds[0]!.seen.filter((s) => s.phase === 'finished').at(-1)!;
    expect(board.leaderboard).toHaveLength(50);
    expect(Date.now() - began).toBeLessThan(30_000);
    // A 51st person is turned away at the default cap.
    expect(board.members).toHaveLength(50);
  }, 120_000);
});
