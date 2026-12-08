import { type INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { GameEngineService } from '../src/modules/game-engine/game-engine.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetState } from './helpers/app';

describe('REAKSIYA and MEMORY (TZ 4.7)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let engine: GameEngineService;
  let n = 0;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    engine = app.get(GameEngineService);
  });
  beforeEach(() => resetState(app));
  afterAll(() => app.close());

  const person = async () => {
    n += 1;
    return prisma.user.create({
      data: { publicId: `rm${String(n).padStart(6, '0')}`, displayName: `R${n}` },
    });
  };
  const later = (ms: number) => new Date(Date.now() + ms);
  const privateOf = async (id: string) =>
    (await prisma.gameSession.findUniqueOrThrow({ where: { id } })).privateState as Record<
      string,
      unknown
    >;

  it('REAKSIYA scores on the server and flags a sub-80 ms press', async () => {
    const user = await person();
    const s = await engine.start(user.id, 'reaction', {});
    const delays = (await privateOf(s.sessionId)).delays as number[];
    const wait = delays.reduce((a, b) => a + b, 0);
    expect((s.state as { delays: number[] }).delays).toEqual(delays);
    const done = await engine.complete(
      user.id,
      s.sessionId,
      s.token,
      { times: [300, 300, 300, 300, 300], score: 99999 },
      later(wait + 1500 + 300),
    );
    expect(done.score).toBe(700);
    expect(done.suspicious).toBe(false);

    const u2 = await person();
    const s2 = await engine.start(u2.id, 'reaction', {});
    const d2 = (await privateOf(s2.sessionId)).delays as number[];
    const fast = await engine.complete(
      u2.id,
      s2.sessionId,
      s2.token,
      { times: [40, 300, 300, 300, 300] },
      later(d2.reduce((a, b) => a + b, 0) + 1300),
    );
    expect(fast.suspicious).toBe(true);
    expect(fast.xpGranted).toBe(0);
  });

  it('MEMORY replays the flips against the secret deck', async () => {
    const user = await person();
    const s = await engine.start(user.id, 'memory', {});
    const deck = (await privateOf(s.sessionId)).deck as number[];
    // the board is dealt to the client (layout only), never any result
    expect((s.state as { symbols: number[] }).symbols).toEqual(deck);
    const seen = new Set<number>();
    const flips: number[] = [];
    deck.forEach((sym, i) => {
      if (seen.has(sym)) return;
      seen.add(sym);
      flips.push(i, deck.indexOf(sym, i + 1));
    });
    const done = await engine.complete(user.id, s.sessionId, s.token, { flips }, later(40_000));
    expect(done.score).toBe(1000 - 40 * 5);
    expect(done.suspicious).toBe(false);

    const u2 = await person();
    const s2 = await engine.start(u2.id, 'memory', {});
    const half = await engine.complete(
      u2.id,
      s2.sessionId,
      s2.token,
      { flips: [0, 1] },
      later(20_000),
    );
    expect(half.score).toBe(0);
  });
});
