import { type INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BASHORAT_LAST_DAY, tashkentDay } from '../src/modules/bot/bashorat';
import { BotService } from '../src/modules/bot/bot.service';
import { GroupDailyService } from '../src/modules/group-play/group-daily.service';
import { GroupQuizService } from '../src/modules/group-play/group-quiz.service';
import { GroupRewardsService } from '../src/modules/group-play/group-rewards.service';
import { PrizesService } from '../src/modules/prizes/prizes.service';
import { SettingsService } from '../src/modules/settings/settings.service';
import { NotificationProcessor } from '../src/modules/notifications/notification.processor';
import { NotificationsService } from '../src/modules/notifications/notifications.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { seedBiz } from '../src/seed/seed-biz';
import { createTestApp, resetState, TEST_BOT_TOKEN } from './helpers/app';
import { signInitData } from './helpers/telegram';

const SECRET = 'test-webhook-secret-0123456789';

interface ApiCall {
  method: string;
  payload: Record<string, unknown>;
}
type Responder = (call: ApiCall) =>
  | {
      ok: boolean;
      result?: unknown;
      error_code?: number;
      description?: string;
      parameters?: Record<string, unknown>;
    }
  | undefined;

describe('Telegram bot and notifications (TZ 3.3, 9.2)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let calls: ApiCall[] = [];
  let responder: Responder = () => undefined;
  let updateId = 1;
  const http = () => request(app.getHttpServer());

  const update = (body: Record<string, unknown>, secret: string | null = SECRET) => {
    const req = http().post('/api/v1/webhooks/telegram');
    if (secret) req.set('X-Telegram-Bot-Api-Secret-Token', secret);
    return req.send({ update_id: updateId++, ...body });
  };

  const from = (id: number, extra: Record<string, unknown> = {}) => ({
    id,
    is_bot: false,
    first_name: 'Sardor',
    language_code: 'uz',
    ...extra,
  });

  const startMessage = (
    id: number,
    text: string,
    chat: Record<string, unknown> = { id, type: 'private' },
  ) => ({
    message: {
      message_id: updateId,
      date: Math.floor(Date.now() / 1000),
      chat,
      from: from(id),
      text,
      entities: [{ type: 'bot_command', offset: 0, length: text.split(' ')[0]!.length }],
    },
  });

  const lastCall = (method: string) => [...calls].reverse().find((c) => c.method === method);

  /** Signs in through the Mini App (initData), optionally with permission to write. */
  const telegramUser = async (id: number, allowWrite = true) => {
    const initData = signInitData(TEST_BOT_TOKEN, {
      user: { id, first_name: 'Author', language_code: 'uz', allows_write_to_pm: allowWrite },
    });
    const res = await http()
      .post('/api/v1/auth/telegram')
      .send({ initData, deviceId: randomUUID() })
      .expect(200);
    return {
      id: res.body.user.id as string,
      publicId: res.body.user.publicId as string,
      token: res.body.accessToken as string,
    };
  };

  const publishQuiz = async (token: string) => {
    const auth = { Authorization: `Bearer ${token}` };
    await http().patch('/api/v1/me').set(auth).send({ ageGroup: '18_plus' }).expect(200);
    await http()
      .post('/api/v1/me/consents')
      .set(auth)
      .send({ kind: 'terms', granted: true })
      .expect(204);
    const quiz = (
      await http().post('/api/v1/quizzes').set(auth).send({ questionCount: 10 }).expect(201)
    ).body as {
      publicId: string;
      questions: { position: number }[];
    };
    for (const q of quiz.questions) {
      await http()
        .put(`/api/v1/quizzes/${quiz.publicId}/questions/${q.position}/choice`)
        .set(auth)
        .send({ choice: 0 })
        .expect(200);
    }
    await http().post(`/api/v1/quizzes/${quiz.publicId}/publish`).set(auth).expect(200);
    return quiz.publicId;
  };

  const friendAnswers = async (publicId: string, name: string) => {
    const guest = await http()
      .post('/api/v1/auth/guest')
      .send({ name, acceptTerms: true, deviceId: randomUUID() })
      .expect(200);
    await http()
      .post(`/api/v1/quizzes/${publicId}/answers`)
      .set('Authorization', `Bearer ${guest.body.accessToken}`)
      .send({ choices: Array(10).fill(0) })
      .expect(200);
  };

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    // Stand-in for the Bot API: record every call, answer like Telegram would.
    app.get(BotService).bot.api.config.use(async (_prev, method, payload) => {
      const call = { method, payload: payload as Record<string, unknown> };
      calls.push(call);
      const custom = responder(call);
      if (custom) return custom as never;
      const result =
        method === 'sendMessage' || method === 'sendPhoto'
          ? { message_id: calls.length, date: 0, chat: { id: 1, type: 'private' } }
          : true;
      return { ok: true, result } as never;
    });
  });
  beforeEach(async () => {
    await resetState(app);
    await seedBiz(prisma);
    calls = [];
    responder = () => undefined;
  });
  afterAll(() => app.close());

  describe('webhook (M3.1)', () => {
    it('rejects updates without the secret token', async () => {
      await update(startMessage(1, '/start'), null).expect(401);
      await update(startMessage(1, '/start'), 'wrong-secret-wrong-secret').expect(401);
      expect(calls).toHaveLength(0);
      await update(startMessage(1, '/start')).expect(200);
      expect(calls).toHaveLength(1);
    });
  });

  describe('/start (M3.2)', () => {
    it('opens the Mini App and marks the user reachable', async () => {
      const user = await telegramUser(5001, false);
      await prisma.telegramIdentity.update({
        where: { userId: user.id },
        data: { botBlockedAt: new Date() },
      });
      await update(startMessage(5001, '/start')).expect(200);
      // The welcome message is a photo with the greeting as its caption.
      const reply = lastCall('sendPhoto')!;
      expect(reply.payload.photo).toBe('https://davra.test/bot/welcome_uz.jpg');
      expect(reply.payload.caption).toContain('Salom, Sardor!');
      expect(JSON.stringify(reply.payload.reply_markup)).toContain(
        '"web_app":{"url":"https://davra.test/"}',
      );
      const identity = await prisma.telegramIdentity.findUniqueOrThrow({
        where: { userId: user.id },
      });
      expect(identity.botStartedAt).not.toBeNull();
      expect(identity.botBlockedAt).toBeNull();
    });

    it('routes a quiz payload to the quiz with ref and src', async () => {
      const author = await telegramUser(5002);
      const publicId = await publishQuiz(author.token);
      await update(startMessage(5003, `/start t_${publicId}_${author.publicId}_i`)).expect(200);
      const markup = JSON.stringify(lastCall('sendMessage')!.payload.reply_markup);
      expect(markup).toContain(
        `https://davra.test/q/${publicId}?ref=${author.publicId}&src=instagram`,
      );
    });

    it('routes duel, group challenge and prize payloads to web_app buttons, never back to the bot', async () => {
      const id = 'Ab3dE5fG7h';
      const ref = 'Zx9yW8vU7t';
      const cases: [string, string][] = [
        [`d_${id}_${ref}_s`, `https://davra.test/d/${id}?ref=${ref}&src=telegram_story`],
        [`g_${id}`, `https://davra.test/g/${id}?src=group`],
        [`p_${id}`, `https://davra.test/prizes?src=telegram`],
        [`c_${id}_${ref}_i`, `https://davra.test/c/${id}?ref=${ref}&src=instagram`],
      ];
      for (const [i, [payload, expected]] of cases.entries()) {
        await update(startMessage(5100 + i, `/start ${payload}`)).expect(200);
        const markup = JSON.stringify(lastCall('sendMessage')!.payload.reply_markup);
        expect(markup).toContain(expected);
        expect(markup).toContain('web_app');
        expect(markup).not.toContain('t.me/');
      }
    });

    it('falls back to the welcome message for an unknown or unpublished payload', async () => {
      await update(startMessage(5110, '/start t_Ab3dE5fG7h')).expect(200);
      expect(JSON.stringify(lastCall('sendPhoto')!.payload.reply_markup)).toContain('lang:');
      await update(startMessage(5111, '/start not-a-payload!!')).expect(200);
      expect(JSON.stringify(lastCall('sendPhoto')!.payload.reply_markup)).toContain('lang:');
    });

    it('routes a letter box payload to the box with ref and src', async () => {
      const box = 'Ab3dE5fG7h';
      const owner = 'Zx9yW8vU7t';
      await update(startMessage(5007, `/start l_${box}_${owner}_i`)).expect(200);
      const markup = JSON.stringify(lastCall('sendMessage')!.payload.reply_markup);
      expect(markup).toContain(`https://davra.test/l/${box}?ref=${owner}&src=instagram`);
    });

    it('confirms a deep-link token so the web profile gets Telegram (TZ 3.1)', async () => {
      const guest = await http()
        .post('/api/v1/auth/guest')
        .send({ name: 'Webchi', acceptTerms: true, deviceId: randomUUID() })
        .expect(200);
      const auth = { Authorization: `Bearer ${guest.body.accessToken}` };
      const start = await http().post('/api/v1/auth/telegram-link/start').set(auth).expect(201);
      await update(startMessage(5004, `/start link_${start.body.linkToken}`)).expect(200);
      expect(lastCall('sendMessage')!.payload.text).toBe(
        'Telegram ulandi! Endi brauzerga qaytishing mumkin.',
      );

      await http()
        .post('/api/v1/auth/telegram-link')
        .set(auth)
        .send({ linkToken: start.body.linkToken, deviceId: randomUUID() })
        .expect(200);
      const identity = await prisma.telegramIdentity.findUniqueOrThrow({
        where: { userId: guest.body.user.id },
      });
      expect(identity.telegramId).toBe(5004n);
      expect(identity.writeAccessAt).not.toBeNull();

      await update(startMessage(5005, '/start link_not-a-real-token')).expect(200);
      expect(lastCall('sendMessage')!.payload.text).toContain('eskirgan');
    });

    it('replies in a group without reading other messages (privacy mode)', async () => {
      await update(
        startMessage(5006, '/start', { id: -100123, type: 'supergroup', title: 'Sinf' }),
      ).expect(200);
      const reply = lastCall('sendMessage')!;
      expect(reply.payload.chat_id).toBe(-100123);
      // web_app buttons are private-chat only; groups get a t.me link.
      expect(JSON.stringify(reply.payload.reply_markup)).toContain(
        'https://t.me/davra_test_bot/app',
      );
    });
  });

  describe('inline mode (M3.3)', () => {
    it("offers the sender's own tests with their ref", async () => {
      const author = await telegramUser(5010);
      const publicId = await publishQuiz(author.token);
      await update({ inline_query: { id: 'q1', from: from(5010), query: '', offset: '' } }).expect(
        200,
      );
      const answer = lastCall('answerInlineQuery')!;
      const results = answer.payload.results as { id: string; reply_markup: unknown }[];
      expect(results.map((r) => r.id)).toEqual([publicId]);
      expect(JSON.stringify(results[0]!.reply_markup)).toContain(
        `?start=t_${publicId}_${author.publicId}_t`,
      );
      expect(answer.payload.button).toMatchObject({ start_parameter: 'create' });
    });
  });

  describe('chat membership (M3.4)', () => {
    const member = (chat: Record<string, unknown>, status: string) => ({
      my_chat_member: {
        chat,
        from: from(5020),
        date: 0,
        old_chat_member: {
          status: 'left',
          user: { id: 123456, is_bot: true, first_name: 'Davra' },
        },
        new_chat_member: { status, user: { id: 123456, is_bot: true, first_name: 'Davra' } },
      },
    });

    it('tracks groups the bot joins and leaves', async () => {
      const chat = { id: -100777, type: 'group', title: '9-B' };
      await update(member(chat, 'member')).expect(200);
      expect(await prisma.botChat.findUnique({ where: { chatId: -100777n } })).toMatchObject({
        status: 'member',
        title: '9-B',
      });
      await update(member(chat, 'left')).expect(200);
      expect((await prisma.botChat.findUniqueOrThrow({ where: { chatId: -100777n } })).status).toBe(
        'left',
      );
    });

    it('greets a group it joins with a start-challenge button (TZ 4.5)', async () => {
      await update(member({ id: -100778, type: 'supergroup', title: '10-A' }, 'member')).expect(
        200,
      );
      const sent = lastCall('sendMessage')!;
      expect(sent.payload.chat_id).toBe(-100778);
      expect(sent.payload.text).toContain('/challenge');
      expect(JSON.stringify(sent.payload.reply_markup)).toContain('gc:start');
    });

    it('tells the person who made it a channel admin what to do next (TZ 2.1)', async () => {
      const chat = { id: -100779, type: 'channel', title: 'Bizning kanal' };
      await update(member(chat, 'administrator')).expect(200);
      const sent = lastCall('sendMessage')!;
      expect(sent.payload.chat_id).toBe(5020);
      expect(sent.payload.text).toContain('Bizning kanal');
    });

    it('starts a challenge from an add-to-group link (`/start challenge`)', async () => {
      const group = { id: -100780, type: 'group', title: '11-B' };
      await update(startMessage(5022, '/start challenge', group)).expect(200);
      // Not signed up yet: the bot asks to open the app first, it does not just say hello.
      expect(lastCall('sendMessage')!.payload.text).toBe(
        'Chellenj boshlash uchun avval Davra’ni oching.',
      );
      await update(startMessage(5022, '/start', group)).expect(200);
      expect(JSON.stringify(lastCall('sendMessage')!.payload.reply_markup)).toContain('gc:start');
    });

    it('marks a user who blocks the bot as unreachable', async () => {
      const user = await telegramUser(5021);
      await update(member({ id: 5021, type: 'private', first_name: 'A' }, 'kicked')).expect(200);
      expect(
        (await prisma.telegramIdentity.findUniqueOrThrow({ where: { userId: user.id } }))
          .botBlockedAt,
      ).not.toBeNull();
    });
  });

  describe('2027 bashorat in groups (Q119)', () => {
    const seasonOver = tashkentDay(new Date()) > BASHORAT_LAST_DAY;
    const press = (id: number, chat: Record<string, unknown>) => ({
      callback_query: {
        id: `cb-${updateId}`,
        from: from(id),
        chat_instance: 'ci',
        data: 'bs:get',
        message: { message_id: 1, date: Math.floor(Date.now() / 1000), chat, text: 'x' },
      },
    });

    it.skipIf(seasonOver)(
      'posts one prediction per person a day, with buttons that spread it',
      async () => {
        const group = { id: -100790, type: 'supergroup', title: 'Oila' };
        await update(startMessage(5030, '/bashorat', group)).expect(200);
        const first = lastCall('sendMessage')!;
        expect(first.payload.chat_id).toBe(-100790);
        expect(first.payload.text).toContain('Sardor, 2027 yil uchun bashoratingiz');
        const buttons = JSON.stringify(first.payload.reply_markup);
        expect(buttons).toContain('bs:get');
        expect(buttons).toContain('startgroup=bashorat');

        await update(startMessage(5030, '/bashorat', group)).expect(200);
        expect(lastCall('sendMessage')!.payload.text).toBe(
          'Sardor, bugungi bashoratingiz yuqorida ✨ Ertaga yangisi chiqadi.',
        );
      },
    );

    it.skipIf(seasonOver)(
      'posts the presser’s own prediction, then answers a second press privately',
      async () => {
        const group = { id: -100791, type: 'group', title: '9-V' };
        await update(press(5031, group)).expect(200);
        expect(lastCall('sendMessage')!.payload.text).toContain('2027 yil uchun bashoratingiz');
        const sends = calls.filter((c) => c.method === 'sendMessage').length;
        await update(press(5031, group)).expect(200);
        expect(calls.filter((c) => c.method === 'sendMessage').length).toBe(sends);
        expect(lastCall('answerCallbackQuery')!.payload).toMatchObject({ show_alert: true });
      },
    );

    it.skipIf(seasonOver)('gives the first prediction from an add-to-group link', async () => {
      const group = { id: -100792, type: 'group', title: 'Kursdoshlar' };
      await update(startMessage(5032, '/start bashorat', group)).expect(200);
      expect(lastCall('sendMessage')!.payload.text).toContain('2027 yil uchun bashoratingiz');
    });

    it.runIf(seasonOver)('says the season is over after its last day', async () => {
      const group = { id: -100793, type: 'group', title: 'Oila' };
      await update(startMessage(5033, '/bashorat', group)).expect(200);
      expect(lastCall('sendMessage')!.payload.text).toContain('mavsumi tugadi');
    });
  });

  describe('button quiz and daily post in groups (Q120)', () => {
    const tap = (id: number, chat: Record<string, unknown>, data: string, name = 'Sardor') => ({
      callback_query: {
        id: `cb-${updateId}`,
        from: from(id, { first_name: name }),
        chat_instance: 'ci',
        data,
        message: { message_id: 1, date: Math.floor(Date.now() / 1000), chat, text: 'x' },
      },
    });
    const seedQuestions = (count = 5) =>
      prisma.blitzQuestion.createMany({
        data: Array.from({ length: count }, (_, i) => ({
          category: 'general',
          lang: 'uz',
          text: `Savol matni ${i}`,
          options: ['a', 'b', 'c', 'd'],
          correct: i % 4,
        })),
      });
    const sends = () => calls.filter((c) => c.method === 'sendMessage');
    const answerButtons = (call: ApiCall) =>
      (
        call.payload.reply_markup as { inline_keyboard: { callback_data: string }[][] }
      ).inline_keyboard[0]!.map((b) => b.callback_data);
    const correctFor = async (call: ApiCall) => {
      const text = String(call.payload.text);
      const rows = await prisma.blitzQuestion.findMany();
      return rows.find((r) => text.includes(r.text))!.correct;
    };

    it('plays five questions with buttons, scores the fastest right answer, and frees the chat', async () => {
      await seedQuestions();
      const group = { id: -100800, type: 'supergroup', title: 'Sinf' };
      await update(tap(5040, group, 'gq:start')).expect(200);
      const first = lastCall('sendMessage')!;
      expect(first.payload.chat_id).toBe(-100800);
      expect(first.payload.text).toContain('Sardor viktorina boshladi');
      expect(first.payload.text).toContain('Savol 1/5');
      const buttons = answerButtons(first);
      expect(buttons).toHaveLength(4);
      const [, , rid] = buttons[0]!.split(':');
      // The correct answer is never in what the group sees.
      expect(JSON.stringify(first.payload)).not.toContain('correct');

      await update(tap(5041, group, 'gq:start')).expect(200);
      expect(lastCall('answerCallbackQuery')!.payload).toMatchObject({ show_alert: true });
      expect(sends()).toHaveLength(1);

      const right = await correctFor(first);
      const wrong = (right + 1) % 4;
      await update(tap(5041, group, `gq:a:${rid}:0:${right}`, 'Ali')).expect(200);
      expect(lastCall('answerCallbackQuery')!.payload.text).toContain('qabul qilindi');
      await update(tap(5041, group, `gq:a:${rid}:0:${wrong}`, 'Ali')).expect(200);
      expect(lastCall('answerCallbackQuery')!.payload.text).toContain('javob berib bo‘ldingiz');
      await update(tap(5042, group, `gq:a:${rid}:0:${wrong}`, 'Vali')).expect(200);

      const quiz = app.get(GroupQuizService);
      await quiz.close(rid!, 0);
      const edit = lastCall('editMessageText')!;
      expect(edit.payload.chat_id).toBe(-100800);
      expect(edit.payload.text).toContain('To‘g‘ri javob');
      expect(edit.payload.text).toContain('Birinchi topganlar: Ali');
      expect(edit.payload.text).toContain('Javob berganlar: 2');
      expect(edit.payload.reply_markup).toBeUndefined();
      expect(lastCall('sendMessage')!.payload.text).toContain('Savol 2/5');

      // A late press and a second close change nothing.
      await update(tap(5043, group, `gq:a:${rid}:0:${right}`, 'Gul')).expect(200);
      expect(lastCall('answerCallbackQuery')!.payload.text).toContain('vaqti tugadi');
      const before = calls.length;
      await quiz.close(rid!, 0);
      expect(calls.length).toBe(before);

      for (let n = 1; n < 5; n++) await quiz.close(rid!, n);
      const board = lastCall('sendMessage')!;
      expect(board.payload.text).toContain('Viktorina tugadi');
      expect(board.payload.text).toMatch(/🥇 Ali — 1[0-5]/);
      expect(board.payload.text).toContain('Vali — 0');
      expect(JSON.stringify(board.payload.reply_markup)).toContain('gq:start');
      expect(JSON.stringify(board.payload.reply_markup)).toContain('startgroup=quiz');

      // The round is over: the group can start the next one.
      await update(tap(5040, group, 'gq:start')).expect(200);
      expect(lastCall('sendMessage')!.payload.text).toContain('Savol 1/5');
    });

    it('starts from /viktorina and the add-to-group link, and says so when no questions exist', async () => {
      const group = { id: -100801, type: 'group', title: 'Oila' };
      await update(startMessage(5044, '/viktorina', group)).expect(200);
      expect(lastCall('sendMessage')!.payload.text).toBe(
        'Viktorina hozir ishlamayapti. Keyinroq urinib ko‘ring.',
      );
      await seedQuestions();
      await update(startMessage(5044, '/start quiz', group)).expect(200);
      expect(lastCall('sendMessage')!.payload.text).toContain('Savol 1/5');
    });

    it('posts once a day in each group with buttons, replaces yesterday’s post, and drops groups that removed the bot', async () => {
      await prisma.botChat.createMany({
        data: [
          { chatId: -100810n, type: 'group', title: 'A', status: 'member' },
          { chatId: -100811n, type: 'supergroup', title: 'B', status: 'administrator' },
          { chatId: -100812n, type: 'group', title: 'C', status: 'left' },
          { chatId: -100813n, type: 'channel', title: 'D', status: 'administrator' },
          { chatId: -100814n, type: 'group', title: 'E', status: 'member' },
        ],
      });
      responder = (call) =>
        call.method === 'sendMessage' && call.payload.chat_id === -100814
          ? {
              ok: false,
              error_code: 403,
              description: 'Forbidden: bot was kicked from the group chat',
            }
          : undefined;
      const daily = app.get(GroupDailyService);
      const day1 = new Date('2026-12-20T13:00:00Z');
      expect(await daily.run(day1, 0)).toEqual({ sent: 2, skipped: 0, gone: 1 });
      const posted = sends().map((c) => c.payload.chat_id);
      expect(posted).toEqual(expect.arrayContaining([-100810, -100811]));
      const post = sends().find((c) => c.payload.chat_id === -100810)!;
      expect(post.payload.text).toContain('Bugungi guruh o‘yini');
      const markup = JSON.stringify(post.payload.reply_markup);
      expect(markup).toContain('gq:start');
      expect(markup).toContain('bs:get');
      expect(markup).toContain('gd:off');
      expect((await prisma.botChat.findUniqueOrThrow({ where: { chatId: -100814n } })).status).toBe(
        'kicked',
      );

      expect(await daily.run(day1, 0)).toMatchObject({ sent: 0, skipped: 2 });

      calls = [];
      const day2 = new Date('2027-01-20T13:00:00Z');
      expect(await daily.run(day2, 0)).toMatchObject({ sent: 2 });
      expect(calls.filter((c) => c.method === 'deleteMessage')).toHaveLength(2);
      // After the prediction season the post offers only the quiz.
      expect(JSON.stringify(lastCall('sendMessage')!.payload.reply_markup)).not.toContain('bs:get');
    });

    it('rewards whoever added the bot once enough other people play in the group (Q121)', async () => {
      const settings = app.get(SettingsService);
      const prizes = app.get(PrizesService);
      const rewards = app.get(GroupRewardsService);
      const sponsor = await prisma.sponsor.create({
        data: {
          name: 'Sellzen',
          contactName: 'A',
          phone: '+998901234567',
          email: 's@x.test',
          status: 'approved',
        },
      });
      const prize = await prisma.prize.create({
        data: {
          sponsorId: sponsor.id,
          code: 'premium7',
          name: 'Sellzen Premium 7 kun',
          validityDays: 30,
          limitMode: 'manual',
          dailyMax: 1000,
          inventory: { create: {} },
        },
      });
      await prizes.importCsv(prize.id, 'codes.csv', 'code\nGA-1\nGA-2', null);
      await prizes.setTodayLimit(prize.id, 1000, '00000000-0000-4000-8000-000000000000');
      const adder = await prisma.user.create({
        data: {
          publicId: 'ga000001',
          displayName: 'Adder',
          isTelegramVerified: true,
          lastActiveAt: new Date(),
          telegramIdentity: { create: { telegramId: 5060n } },
        },
      });
      try {
        // Off by default: no prize set, no hint and no award.
        expect(await rewards.run()).toEqual({ checked: 0, awarded: 0, held: 0 });
        await settings.set('group_add.prize', prize.id);
        await settings.set('group_add.min_players', 2);
        await settings.set('group_add.min_members', 3);
        let memberCount = 12;
        responder = (call) =>
          call.method === 'getChatMemberCount' ? { ok: true, result: memberCount } : undefined;

        const group = { id: -100830, type: 'supergroup', title: 'Qo‘shnilar' };
        await update({
          my_chat_member: {
            chat: group,
            from: from(5060),
            date: 0,
            old_chat_member: {
              status: 'left',
              user: { id: 123456, is_bot: true, first_name: 'Davra' },
            },
            new_chat_member: {
              status: 'member',
              user: { id: 123456, is_bot: true, first_name: 'Davra' },
            },
          },
        }).expect(200);
        const hint = sends().find((c) => c.payload.chat_id === 5060)!;
        expect(hint.payload.text).toContain('Qo‘shnilar');
        expect(hint.payload.text).toContain('Sellzen Premium 7 kun');

        expect(await rewards.run()).toMatchObject({ checked: 1, awarded: 0 });

        await seedQuestions();
        await update(tap(5061, group, 'gq:start', 'Ali')).expect(200);
        const [, , rid] = answerButtons(lastCall('sendMessage')!)[0]!.split(':');
        // The adder's own answer does not count toward the reward.
        await update(tap(5060, group, `gq:a:${rid}:0:0`, 'Adder')).expect(200);
        await update(tap(5061, group, `gq:a:${rid}:0:1`, 'Ali')).expect(200);
        expect(await rewards.run()).toMatchObject({ awarded: 0 });

        // Enough players, but too small a group: still nothing.
        await update(tap(5062, group, `gq:a:${rid}:0:2`, 'Vali')).expect(200);
        memberCount = 2;
        expect(await rewards.run()).toMatchObject({ awarded: 0 });

        memberCount = 12;
        expect(await rewards.run()).toMatchObject({ awarded: 1 });
        expect(
          await prisma.voucher.count({ where: { userId: adder.id, source: 'group_add' } }),
        ).toBe(1);
        // Once per group.
        expect(await rewards.run()).toMatchObject({ awarded: 0 });
      } finally {
        await settings.set('group_add.prize', '');
        await settings.set('group_add.min_players', 5);
        await settings.set('group_add.min_members', 10);
      }
    });

    it('lets only a group admin switch the daily post off and on', async () => {
      await prisma.botChat.create({
        data: { chatId: -100820n, type: 'group', title: 'A', status: 'member' },
      });
      const group = { id: -100820, type: 'group', title: 'A' };
      let status = 'member';
      responder = (call) =>
        call.method === 'getChatMember'
          ? { ok: true, result: { status, user: from(5050) } }
          : undefined;
      await update(tap(5050, group, 'gd:off')).expect(200);
      expect(lastCall('answerCallbackQuery')!.payload.text).toContain('faqat guruh adminlari');

      status = 'administrator';
      await update(tap(5050, group, 'gd:off')).expect(200);
      expect(lastCall('editMessageText')!.payload.text).toContain('o‘chirildi');
      const daily = app.get(GroupDailyService);
      expect(await daily.run(new Date('2026-12-21T13:00:00Z'), 0)).toMatchObject({
        sent: 0,
        skipped: 1,
      });

      await update(tap(5050, group, 'gd:on')).expect(200);
      expect(await daily.run(new Date('2026-12-22T13:00:00Z'), 0)).toMatchObject({ sent: 1 });
    });
  });

  describe('notifications (M3.5, M3.6)', () => {
    it('tells the author about new answers: 5 a day, then a digest (TZ 4.1)', async () => {
      const author = await telegramUser(5030);
      const publicId = await publishQuiz(author.token);
      for (let i = 0; i < 6; i++) await friendAnswers(publicId, `Dost${i}`);
      const rows = await prisma.notification.findMany({
        where: { userId: author.id },
        orderBy: { createdAt: 'asc' },
      });
      expect(rows.map((r) => r.status)).toEqual([
        'pending',
        'pending',
        'pending',
        'pending',
        'pending',
        'batched',
      ]);

      const processor = app.get(NotificationProcessor);
      expect(await processor.processSend(rows[0]!.id)).toEqual({ status: 'sent' });
      const sent = lastCall('sendMessage')!;
      expect(sent.payload).toMatchObject({
        chat_id: 5030,
        text: '🏔 Dost0 tog‘ingga chiqdi: 10/10. Kim tepada? 👀',
      });
      expect(JSON.stringify(sent.payload.reply_markup)).toContain(
        `https://davra.test/q/${publicId}`,
      );

      // Same chat again within a second: delayed for this chat only (TZ 9.2 ~1 msg/s per chat).
      expect(await processor.processSend(rows[1]!.id)).toEqual({
        status: 'retry',
        delayMs: 1000,
        global: false,
      });
    });

    it('sends the digest once for everything batched today', async () => {
      const author = await telegramUser(5031);
      await prisma.notification.createMany({
        data: [1, 2, 3].map((n) => ({
          userId: author.id,
          kind: 'quiz_answer',
          priority: 'service' as const,
          status: 'batched' as const,
          payload: { n },
        })),
      });
      const day = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);
      const processor = app.get(NotificationProcessor);
      expect(await processor.processDigest(author.id, 'quiz_answer', day)).toEqual({
        status: 'sent',
      });
      expect(lastCall('sendMessage')!.payload.text).toBe(
        'Bugun testlaringga yana 3 do‘st javob berdi.',
      );
      expect(await processor.processDigest(author.id, 'quiz_answer', day)).toEqual({
        status: 'skipped',
        reason: 'empty_digest',
      });
    });

    it('marks the user unreachable on 403 and drops their queued messages (TZ 3.3)', async () => {
      const author = await telegramUser(5032);
      const service = app.get(NotificationsService);
      await service.notify(author.id, 'quiz_answer', {
        publicId: 'AAAAAAAAAA',
        friendName: 'A',
        score: 1,
        total: 10,
      });
      await service.notify(author.id, 'quiz_answer', {
        publicId: 'AAAAAAAAAA',
        friendName: 'B',
        score: 2,
        total: 10,
      });
      const [first, second] = await prisma.notification.findMany({
        where: { userId: author.id },
        orderBy: { createdAt: 'asc' },
      });
      responder = (c) =>
        c.method === 'sendMessage'
          ? { ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' }
          : undefined;

      expect(await app.get(NotificationProcessor).processSend(first!.id)).toEqual({
        status: 'failed',
        reason: 'bot_unreachable',
      });
      const identity = await prisma.telegramIdentity.findUniqueOrThrow({
        where: { userId: author.id },
      });
      expect(identity.botBlockedAt).not.toBeNull();
      expect(
        (await prisma.notification.findUniqueOrThrow({ where: { id: second!.id } })).status,
      ).toBe('skipped');
      // New notifications are not even queued.
      expect(await service.notify(author.id, 'quiz_answer', { publicId: 'AAAAAAAAAA' })).toBe(
        'skipped',
      );
    });

    it('pauses the whole queue for retry_after on 429 (TZ 9.2)', async () => {
      const author = await telegramUser(5033);
      await app.get(NotificationsService).notify(author.id, 'quiz_answer', {
        publicId: 'AAAAAAAAAA',
        friendName: 'A',
        score: 1,
        total: 10,
      });
      const row = await prisma.notification.findFirstOrThrow({ where: { userId: author.id } });
      responder = (c) =>
        c.method === 'sendMessage'
          ? {
              ok: false,
              error_code: 429,
              description: 'Too Many Requests: retry after 7',
              parameters: { retry_after: 7 },
            }
          : undefined;
      expect(await app.get(NotificationProcessor).processSend(row.id)).toEqual({
        status: 'retry',
        delayMs: 7000,
        global: true,
      });
      expect((await prisma.notification.findUniqueOrThrow({ where: { id: row.id } })).status).toBe(
        'pending',
      );
    });

    it('skips users without Telegram or without permission to write', async () => {
      const guest = await http()
        .post('/api/v1/auth/guest')
        .send({ name: 'Mehmon', acceptTerms: true, deviceId: randomUUID() })
        .expect(200);
      const service = app.get(NotificationsService);
      expect(await service.notify(guest.body.user.id, 'quiz_answer', {})).toBe('skipped');
      const silent = await telegramUser(5034, false);
      expect(await service.notify(silent.id, 'quiz_answer', {})).toBe('skipped');
      const reasons = (await prisma.notification.findMany()).map((n) => n.reason).sort();
      expect(reasons).toEqual(['bot_unreachable', 'no_telegram']);

      // The Mini App reports requestWriteAccess → reachable.
      await http()
        .post('/api/v1/me/telegram/write-access')
        .set('Authorization', `Bearer ${silent.token}`)
        .expect(204);
      expect(await service.notify(silent.id, 'quiz_answer', { publicId: 'AAAAAAAAAA' })).toBe(
        'queued',
      );
    });
  });
});
