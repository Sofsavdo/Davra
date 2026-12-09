import { type INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BotService } from '../src/modules/bot/bot.service';
import { createTestApp, resetState, TEST_BOT_TOKEN } from './helpers/app';
import { signInitData } from './helpers/telegram';

describe('Mini App card share: picture + caption + link (Bot API 8.0)', () => {
  let app: INestApplication;
  const save = vi.fn();
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    Object.assign(app.get(BotService).bot.api as unknown as object, {
      savePreparedInlineMessage: save,
    });
  });
  beforeEach(async () => {
    await resetState(app);
    save.mockReset().mockResolvedValue({ id: 'prep-1' });
  });
  afterAll(() => app.close());

  const body = (url: string) => ({
    quizId: 'abcDEF1234',
    text: 'Meni qanchalik yaxshi bilasan?',
    url,
    button: 'Testni ochish',
  });

  it('prepares the message for a Telegram user and refuses foreign links', async () => {
    const login = await http()
      .post('/api/v1/auth/telegram')
      .send({
        initData: signInitData(TEST_BOT_TOKEN, { user: { id: 7001, first_name: 'Ali' } }),
        deviceId: randomUUID(),
      })
      .expect(200);
    const auth = { Authorization: `Bearer ${login.body.accessToken}` };
    const bot = app.get(BotService).links.botUsername;

    const ok = await http()
      .post('/api/v1/share/prepared')
      .set(auth)
      .send(body(`https://t.me/${bot}?start=x`))
      .expect(200);
    expect(ok.body).toEqual({ id: 'prep-1' });
    const [userId, result] = save.mock.calls[0] as [number, { caption: string; photo_url: string }];
    expect(userId).toBe(7001);
    expect(result.photo_url).toContain('/card/quiz/abcDEF1234/preview');
    expect(result.caption).toMatch(/yaxshi bilasan\?\n\nhttps:\/\/t\.me\//);

    await http()
      .post('/api/v1/share/prepared')
      .set(auth)
      .send(body('https://evil.example/x'))
      .expect(422);
    await http()
      .post('/api/v1/share/prepared')
      .send(body(`https://t.me/${bot}`))
      .expect(401);
  });

  it('needs a verified Telegram account', async () => {
    const guest = await http()
      .post('/api/v1/auth/guest')
      .send({ name: 'Mehmon', acceptTerms: true, deviceId: randomUUID(), ageGroup: '18_plus' })
      .expect(200);
    const token = guest.body.accessToken as string;
    const bot = app.get(BotService).links.botUsername;
    const res = await http()
      .post('/api/v1/share/prepared')
      .set({ Authorization: `Bearer ${token}` })
      .send(body(`https://t.me/${bot}`))
      .expect(422);
    expect(res.body.error.code).toBe('TELEGRAM_REQUIRED');
  });
});
