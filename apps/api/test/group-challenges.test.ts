import { type INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BotService } from '../src/modules/bot/bot.service';
import { GroupChallengesService } from '../src/modules/group-challenges/group-challenges.service';
import { SettingsService } from '../src/modules/settings/settings.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { seedBlitz } from '../src/seed/seed-blitz';
import { createTestApp, resetState, TEST_BOT_TOKEN } from './helpers/app';
import { signInitData } from './helpers/telegram';

interface Person {
  id: string;
  token: string;
  telegramId: number;
}

const CHAT = -1009876543210;

describe('Group challenge (TZ 4.5)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let challenges: GroupChallengesService;
  let settings: SettingsService;
  const api = { sendMessage: vi.fn(), editMessageText: vi.fn() };
  const http = () => request(app.getHttpServer());
  const as = (p: Person) => ({ Authorization: `Bearer ${p.token}` });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    challenges = app.get(GroupChallengesService);
    settings = app.get(SettingsService);
    Object.assign(app.get(BotService).bot.api as unknown as object, api);
  });
  beforeEach(async () => {
    await resetState(app);
    settings.invalidate();
    await seedBlitz(prisma);
    api.sendMessage.mockReset().mockResolvedValue({ message_id: 501 });
    api.editMessageText.mockReset().mockResolvedValue(true);
  });
  afterAll(() => app.close());

  const telegramUser = async (telegramId: number, name = `User${telegramId}`): Promise<Person> => {
    const res = await http()
      .post('/api/v1/auth/telegram')
      .send({
        initData: signInitData(TEST_BOT_TOKEN, {
          user: { id: telegramId, first_name: name, language_code: 'uz' },
        }),
        deviceId: randomUUID(),
      })
      .expect(200);
    return { id: res.body.user.id, token: res.body.accessToken, telegramId };
  };
  const start = (p: Person, args = '') =>
    challenges.startFromChat({
      chatId: CHAT,
      chatTitle: 'Do‘stlar',
      telegramId: p.telegramId,
      languageCode: 'uz',
      args,
    });
  const finish = async (userId: string, score: number, secondsAfter: number) => {
    const session = await prisma.gameSession.findFirstOrThrow({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
    await prisma.gameSession.update({
      where: { id: session.id },
      data: { status: 'completed', score, completedAt: new Date(Date.now() + secondsAfter * 1000) },
    });
  };

  it('posts one card per group with a play link, refuses strangers and a second challenge', async () => {
    const a = await telegramUser(2001);
    expect(await start(a, 'poker')).toEqual({ ok: false, reason: 'usage' });
    expect(
      await challenges.startFromChat({
        chatId: CHAT,
        chatTitle: null,
        telegramId: 99999,
        args: '',
      }),
    ).toEqual({
      ok: false,
      reason: 'need_app',
    });
    const first = await start(a, 'blitz 12');
    expect(first.ok).toBe(true);
    const [chat, text, extra] = api.sendMessage.mock.calls[0]!;
    expect(chat).toBe(CHAT);
    expect(text).toContain('BLITZ');
    const url = extra.reply_markup.inline_keyboard[0][0].url as string;
    expect(url).toContain('?start=');
    expect(await start(a)).toEqual({ ok: false, reason: 'busy' });
    expect(await prisma.groupChallenge.count()).toBe(1);
  });

  it('members play the same questions once; the top is public and flagged plays are left out', async () => {
    const a = await telegramUser(2001, 'Anvar');
    const b = await telegramUser(2002, 'Bobur');
    const c = await telegramUser(2003, 'Cavlon');
    const out = await start(a);
    if (!out.ok) throw new Error('not started');
    const id = out.publicId;

    const pa = await http().post(`/api/v1/group-challenges/${id}/play`).set(as(a)).expect(200);
    const pb = await http().post(`/api/v1/group-challenges/${id}/play`).set(as(b)).expect(200);
    const ids = (r: { body: { session: { state: { questions: { id: string }[] } } } }) =>
      r.body.session.state.questions.map((q) => q.id);
    expect(ids(pb)).toEqual(ids(pa));
    expect(JSON.stringify(pa.body)).not.toMatch(/correct/i);
    const again = await http().post(`/api/v1/group-challenges/${id}/play`).set(as(a)).expect(409);
    expect(again.body.error.code).toBe('ALREADY_PLAYED');
    await http().post(`/api/v1/group-challenges/${id}/play`).set(as(c)).expect(200);

    await finish(a.id, 40, 1);
    await finish(b.id, 70, 2);
    await finish(c.id, 99, 3);
    await prisma.gameSession.updateMany({ where: { userId: c.id }, data: { suspicious: true } });

    const view = (await http().get(`/api/v1/group-challenges/${id}`).set(as(a)).expect(200)).body;
    expect(view.players).toBe(3);
    expect(view.top.map((t: { name: string }) => t.name)).toEqual(['Bobur', 'Anvar']);
    expect(view.top[1]).toMatchObject({ isMe: true, score: 40 });
    expect(view.me).toMatchObject({ state: 'done', score: 40 });
    // A visitor can look without signing in.
    const visitor = (await http().get(`/api/v1/group-challenges/${id}`).expect(200)).body;
    expect(visitor.canPlay).toBe(false);
    expect(JSON.stringify(visitor)).not.toContain(a.id);
  });

  it('lets a member replay up to 3 times: one at a time, best score counts', async () => {
    const a = await telegramUser(2001, 'Anvar');
    const out = await start(a);
    if (!out.ok) throw new Error('not started');
    const play = () => http().post(`/api/v1/group-challenges/${out.publicId}/play`).set(as(a));
    await play().expect(200);
    await finish(a.id, 40, 1);
    let view = (await http().get(`/api/v1/group-challenges/${out.publicId}`).set(as(a))).body;
    expect(view.canPlay).toBe(true);
    expect(view.me.attemptsLeft).toBe(2);
    await play().expect(200);
    // The second attempt is still running.
    expect((await play().expect(409)).body.error.code).toBe('ALREADY_PLAYED');
    await finish(a.id, 25, 2);
    await play().expect(200);
    await finish(a.id, 80, 3);
    view = (await http().get(`/api/v1/group-challenges/${out.publicId}`).set(as(a))).body;
    expect(view.me).toMatchObject({ state: 'done', score: 80, attemptsLeft: 0 });
    expect(view.canPlay).toBe(false);
    expect(view.players).toBe(1);
    expect(view.top).toHaveLength(1);
    expect((await play().expect(409)).body.error.code).toBe('NO_ATTEMPTS_LEFT');
  });

  it('edits the card when the top changes (not more than every 30 s) and closes it once at the end', async () => {
    const a = await telegramUser(2001, 'Anvar');
    const out = await start(a, 'blitz 1');
    if (!out.ok) throw new Error('not started');
    const row = await prisma.groupChallenge.findFirstOrThrow();
    const t0 = new Date();
    expect(await challenges.refresh(new Date(t0.getTime() + 60_000))).toEqual({
      edited: 0,
      finished: 0,
    });

    await http().post(`/api/v1/group-challenges/${out.publicId}/play`).set(as(a)).expect(200);
    await finish(a.id, 55, 0);
    // Changed, but too soon after the last edit.
    expect((await challenges.refresh(new Date(t0.getTime() + 5_000))).edited).toBe(0);
    expect(await challenges.refresh(new Date(t0.getTime() + 61_000))).toEqual({
      edited: 1,
      finished: 0,
    });
    const [chat, messageId, text] = api.editMessageText.mock.calls[0]!;
    expect([chat, messageId]).toEqual([CHAT, 501]);
    expect(text).toContain('Anvar — 55');
    expect(await challenges.refresh(new Date(t0.getTime() + 62_000))).toEqual({
      edited: 0,
      finished: 0,
    });

    // The deadline passes: a final edit and one new message with the next-challenge hint.
    const end = new Date(row.endsAt.getTime() + 1000);
    api.sendMessage.mockClear();
    expect(await challenges.refresh(end)).toEqual({ edited: 0, finished: 1 });
    expect(api.sendMessage).toHaveBeenCalledTimes(1);
    expect(api.sendMessage.mock.calls[0]![1]).toContain('/challenge');
    expect(await challenges.refresh(new Date(end.getTime() + 60_000))).toEqual({
      edited: 0,
      finished: 0,
    });
    expect(api.sendMessage).toHaveBeenCalledTimes(1);

    const late = await telegramUser(2002);
    const ended = await http()
      .post(`/api/v1/group-challenges/${out.publicId}/play`)
      .set(as(late))
      .expect(409);
    expect(ended.body.error.code).toBe('CHALLENGE_ENDED');
    // A new challenge can start in the same group.
    expect((await start(a)).ok).toBe(true);
  });
});
