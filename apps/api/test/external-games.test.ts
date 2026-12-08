import { generateKeyPairSync, sign } from 'node:crypto';
import { type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { signedMessage } from '../src/modules/external-games/external-game-rules';
import { ExternalGamesService } from '../src/modules/external-games/external-games.service';
import { GameEngineService } from '../src/modules/game-engine/game-engine.service';
import { XpService } from '../src/modules/game-engine/xp.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetState } from './helpers/app';

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const pem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
const sig = (code: string, id: string, score: number) =>
  sign(null, signedMessage(code, id, score), privateKey).toString('base64');

describe('external games (TZ 4.8)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let svc: ExternalGamesService;
  let engine: GameEngineService;
  let xp: XpService;
  let n = 0;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    svc = app.get(ExternalGamesService);
    engine = app.get(GameEngineService);
    xp = app.get(XpService);
  });
  beforeEach(() => resetState(app));
  afterAll(() => app.close());

  const person = async () => {
    n += 1;
    return prisma.user.create({
      data: { publicId: `eg${String(n).padStart(6, '0')}`, displayName: `E${n}` },
    });
  };
  const register = (over: Record<string, unknown> = {}) =>
    svc.upsert('ball-run', {
      titles: { uz: 'Ball Run', ru: 'Ball Run' },
      url: 'https://games.example.com/ball?lang=uz',
      publicKey: pem,
      active: true,
      xpReward: 15,
      minDurationMs: 0,
      adRights: { adsAllowed: false, notes: 'Provider keeps in-game ads' },
      ...over,
    });
  const play = (userId: string) => svc.start(userId, 'ball-run');

  it('lists only playable games and builds a sandbox launch url', async () => {
    const u = await person();
    await register();
    expect(await svc.catalogue('uz')).toEqual([
      { code: 'ball-run', title: 'Ball Run', origin: 'https://games.example.com' },
    ]);
    const s = await play(u.id);
    expect(s.launchUrl).toBe(`https://games.example.com/ball?lang=uz&davra_session=${s.sessionId}`);
    expect(JSON.stringify(s)).not.toMatch(/publicKey|BEGIN/);
  });

  it('refuses unlicensed, inactive and badly configured games', async () => {
    const u = await person();
    await register({
      licenseUntil: new Date(Date.now() - 1000),
      licenseFrom: new Date(Date.now() - 86_400_000),
    });
    expect(await svc.catalogue('uz')).toEqual([]);
    await expect(svc.start(u.id, 'ball-run')).rejects.toMatchObject({
      response: { code: 'EXTERNAL_UNAVAILABLE' },
    });
    await expect(register({ url: 'http://games.example.com' })).rejects.toMatchObject({
      response: { code: 'EXTERNAL_URL' },
    });
    await expect(register({ publicKey: 'nope' })).rejects.toMatchObject({
      response: { code: 'EXTERNAL_KEY' },
    });
  });

  it('pays only on a valid signed callback, once, and ignores a changed repeat', async () => {
    const u = await person();
    await register();
    const s = await play(u.id);
    await http()
      .post('/api/v1/external-games/ball-run/callback')
      .send({ sessionId: s.sessionId, score: 900, signature: sig('ball-run', s.sessionId, 100) })
      .expect(401);
    await http()
      .post('/api/v1/external-games/ball-run/callback')
      .send({ sessionId: s.sessionId, score: 100, signature: sig('ball-run', s.sessionId, 100) })
      .expect(200)
      .expect({ ok: true, repeated: false });
    await http()
      .post('/api/v1/external-games/ball-run/callback')
      .send({ sessionId: s.sessionId, score: 100, signature: sig('ball-run', s.sessionId, 100) })
      .expect(200)
      .expect({ ok: true, repeated: true });
    expect((await xp.summary(u.id)).xpTotal).toBe(15);
    const row = await prisma.gameSession.findUniqueOrThrow({ where: { id: s.sessionId } });
    expect(row).toMatchObject({ score: 100, status: 'completed', suspicious: false });
  });

  it('a player cannot finish the session from the browser with the session token', async () => {
    const u = await person();
    await register();
    const s = await play(u.id);
    await expect(
      engine.complete(u.id, s.sessionId, s.token, { score: 99999 }),
    ).rejects.toMatchObject({
      response: { code: 'SESSION_SERVER_ONLY' },
    });
  });

  it('flags an out-of-range score and an instant finish', async () => {
    const u = await person();
    await register({ maxScore: 500, minDurationMs: 60_000 });
    const s = await play(u.id);
    await http()
      .post('/api/v1/external-games/ball-run/callback')
      .send({ sessionId: s.sessionId, score: 9999, signature: sig('ball-run', s.sessionId, 9999) })
      .expect(200);
    const row = await prisma.gameSession.findUniqueOrThrow({ where: { id: s.sessionId } });
    expect(row.suspicious).toBe(true);
    expect(row.flags).toEqual(expect.arrayContaining(['score_out_of_range', 'too_fast']));
    expect(row.score).toBe(500);
    expect((await xp.summary(u.id)).xpTotal).toBe(0);
  });

  it('rejects a callback signed for another game or for an unknown session', async () => {
    const u = await person();
    await register();
    await svc.upsert('other-game', {
      titles: { uz: 'Other' },
      url: 'https://other.example.com/x',
      publicKey: generateKeyPairSync('ed25519')
        .publicKey.export({ type: 'spki', format: 'pem' })
        .toString(),
      active: true,
    });
    const s = await play(u.id);
    await http()
      .post('/api/v1/external-games/other-game/callback')
      .send({ sessionId: s.sessionId, score: 1, signature: sig('other-game', s.sessionId, 1) })
      .expect(401);
    await http()
      .post('/api/v1/external-games/ball-run/callback')
      .send({
        sessionId: '00000000-0000-4000-8000-000000000000',
        score: 1,
        signature: sig('ball-run', '00000000-0000-4000-8000-000000000000', 1),
      })
      .expect(401);
  });
});
