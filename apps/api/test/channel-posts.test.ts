import { type INestApplication } from '@nestjs/common';
import { GrammyError } from 'grammy';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChannelPostsService } from '../src/modules/channel-posts/channel-posts.service';
import { BotService } from '../src/modules/bot/bot.service';
import { SettingsService } from '../src/modules/settings/settings.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetState, TEST_BOT_TOKEN } from './helpers/app';
import { signInitData } from './helpers/telegram';

interface Person {
  id: string;
  token: string;
  telegramId: number;
}

const CHANNEL_ID = -1001234567890;
const BOT_ID = Number(TEST_BOT_TOKEN.split(':')[0]);

describe('Post to my channel (TZ 2.1)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let posts: ChannelPostsService;
  let settings: SettingsService;
  const api = {
    getChat: vi.fn(),
    getChatMember: vi.fn(),
    sendMessage: vi.fn(),
    editMessageText: vi.fn(),
  };
  const http = () => request(app.getHttpServer());
  const as = (p: Person) => ({ Authorization: `Bearer ${p.token}` });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    posts = app.get(ChannelPostsService);
    settings = app.get(SettingsService);
    Object.assign(app.get(BotService).bot.api as unknown as object, api);
  });
  beforeEach(async () => {
    await resetState(app);
    settings.invalidate();
    for (const fn of Object.values(api)) fn.mockReset();
    api.getChat.mockResolvedValue({ id: CHANNEL_ID, type: 'channel', title: 'My channel' });
    api.getChatMember.mockImplementation(async (_chat: number, userId: number) =>
      userId === BOT_ID
        ? { status: 'administrator', can_post_messages: true, can_edit_messages: true }
        : { status: 'creator' },
    );
    api.sendMessage.mockResolvedValue({ message_id: 77 });
    api.editMessageText.mockResolvedValue(true);
  });
  afterAll(() => app.close());

  const telegramUser = async (telegramId: number): Promise<Person> => {
    const res = await http()
      .post('/api/v1/auth/telegram')
      .send({
        initData: signInitData(TEST_BOT_TOKEN, {
          user: { id: telegramId, first_name: `User${telegramId}`, language_code: 'uz' },
        }),
        deviceId: randomUUID(),
      })
      .expect(200);
    return { id: res.body.user.id, token: res.body.accessToken, telegramId };
  };
  const guest = async (name: string): Promise<Person> => {
    const res = await http()
      .post('/api/v1/auth/guest')
      .send({ name, acceptTerms: true, deviceId: randomUUID(), ageGroup: '18_plus' })
      .expect(200);
    return { id: res.body.user.id, token: res.body.accessToken, telegramId: 0 };
  };

  const quizFor = async (author: Person, publicId = 'ChanQuiz01') => {
    const opts = [
      { emoji: 'a', text: 'A' },
      { emoji: 'b', text: 'B' },
      { emoji: 'c', text: 'C' },
      { emoji: 'd', text: 'D' },
    ];
    const banks = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        prisma.bizQuestion.create({
          data: {
            groupKey: randomUUID(),
            lang: 'uz',
            section: 'habits',
            text: `Q${i}?`,
            options: opts,
          },
        }),
      ),
    );
    return prisma.quiz.create({
      data: {
        publicId,
        authorId: author.id,
        lang: 'en',
        questionCount: 10,
        status: 'published',
        publishedAt: new Date(),
        questions: {
          create: banks.map((b, position) => ({ position, questionId: b.id, authorChoice: 0 })),
        },
      },
    });
  };
  const answer = async (quizId: string, name: string, score: number) => {
    const f = await guest(name);
    await prisma.quizAnswer.create({
      data: { quizId, userId: f.id, choices: Array(10).fill(0), score },
    });
    await prisma.quiz.update({
      where: { id: quizId },
      data: { friendsAnswered: { increment: 1 } },
    });
  };

  it('posts the quiz with a link button and keeps one live post per channel and quiz', async () => {
    const a = await telegramUser(1001);
    await quizFor(a);
    const res = await http()
      .post('/api/v1/channel-posts')
      .set(as(a))
      .send({ channel: 'https://t.me/my_channel', quizPublicId: 'ChanQuiz01' })
      .expect(201);
    expect(res.body).toMatchObject({
      channelName: '@my_channel',
      status: 'active',
      quizPublicId: 'ChanQuiz01',
    });
    const [chat, text, extra] = api.sendMessage.mock.calls[0]!;
    expect(chat).toBe(CHANNEL_ID);
    expect(text).toContain('0');
    const url = extra.reply_markup.inline_keyboard[0][0].url as string;
    expect(url).toContain('t.me/');
    expect(url).toContain('?start=');
    await http()
      .post('/api/v1/channel-posts')
      .set(as(a))
      .send({ channel: '@my_channel', quizPublicId: 'ChanQuiz01' })
      .expect(409);
    expect((await http().get('/api/v1/channel-posts').set(as(a)).expect(200)).body).toHaveLength(1);
  });

  it('refuses guests, non-owners, non-admins, a bot without rights and private chats', async () => {
    const a = await telegramUser(1001);
    await quizFor(a);
    const g = await guest('Mehmon');
    await http()
      .post('/api/v1/channel-posts')
      .set(as(g))
      .send({ channel: '@my_channel', quizPublicId: 'ChanQuiz01' })
      .expect(403);
    const other = await telegramUser(1002);
    await http()
      .post('/api/v1/channel-posts')
      .set(as(other))
      .send({ channel: '@my_channel', quizPublicId: 'ChanQuiz01' })
      .expect(404);
    await http()
      .post('/api/v1/channel-posts')
      .set(as(a))
      .send({ channel: '-100123', quizPublicId: 'ChanQuiz01' })
      .expect(400);

    api.getChatMember.mockImplementation(async (_c: number, id: number) =>
      id === BOT_ID
        ? { status: 'administrator', can_post_messages: true, can_edit_messages: true }
        : { status: 'member' },
    );
    const notAdmin = await http()
      .post('/api/v1/channel-posts')
      .set(as(a))
      .send({ channel: '@my_channel', quizPublicId: 'ChanQuiz01' })
      .expect(403);
    expect(notAdmin.body.error.code).toBe('NOT_CHANNEL_ADMIN');

    api.getChatMember.mockImplementation(async (_c: number, id: number) =>
      id === BOT_ID
        ? { status: 'administrator', can_post_messages: true, can_edit_messages: false }
        : { status: 'creator' },
    );
    const noRights = await http()
      .post('/api/v1/channel-posts')
      .set(as(a))
      .send({ channel: '@my_channel', quizPublicId: 'ChanQuiz01' })
      .expect(400);
    expect(noRights.body.error.code).toBe('BOT_NOT_ADMIN');

    api.getChat.mockResolvedValue({ id: 5, type: 'supergroup', title: 'Group' });
    const group = await http()
      .post('/api/v1/channel-posts')
      .set(as(a))
      .send({ channel: '@my_group', quizPublicId: 'ChanQuiz01' })
      .expect(400);
    expect(group.body.error.code).toBe('NOT_A_CHANNEL');
    expect(api.sendMessage).not.toHaveBeenCalled();
  });

  it('limits live posts per person', async () => {
    const a = await telegramUser(1001);
    await quizFor(a);
    await settings.set('channel_posts.max_active_per_user', 1);
    api.getChat.mockImplementation(async (name: string) => ({
      id: name === '@one_channel' ? -1001 : -1002,
      type: 'channel',
      title: name,
    }));
    await http()
      .post('/api/v1/channel-posts')
      .set(as(a))
      .send({ channel: '@one_channel', quizPublicId: 'ChanQuiz01' })
      .expect(201);
    const second = await http()
      .post('/api/v1/channel-posts')
      .set(as(a))
      .send({ channel: '@two_channel', quizPublicId: 'ChanQuiz01' })
      .expect(409);
    expect(second.body.error.code).toBe('CHANNEL_POST_LIMIT');
  });

  it('refresh edits the post with the new top, at most once per 30 s, and stops a broken post', async () => {
    const a = await telegramUser(1001);
    const quiz = await quizFor(a);
    await http()
      .post('/api/v1/channel-posts')
      .set(as(a))
      .send({ channel: '@my_channel', quizPublicId: 'ChanQuiz01' })
      .expect(201);
    const created = new Date();

    // Nothing changed: no edit.
    expect(await posts.refresh(new Date(created.getTime() + 60_000))).toEqual({
      edited: 0,
      stopped: 0,
    });
    expect(api.editMessageText).not.toHaveBeenCalled();

    await answer(quiz.id, 'Dilnoza', 9);
    await answer(quiz.id, 'Sardor', 7);
    // Too soon after the post was made: kept for the next run.
    expect((await posts.refresh(new Date(created.getTime() + 5_000))).edited).toBe(0);
    const later = new Date(created.getTime() + 61_000);
    expect(await posts.refresh(later)).toEqual({ edited: 1, stopped: 0 });
    const [chat, messageId, text] = api.editMessageText.mock.calls[0]!;
    expect([chat, messageId]).toEqual([CHANNEL_ID, 77]);
    expect(text).toContain('Dilnoza — 9/10');
    expect(text).toContain('2');
    // The same numbers again: nothing to send.
    expect(await posts.refresh(new Date(later.getTime() + 60_000))).toEqual({
      edited: 0,
      stopped: 0,
    });

    await answer(quiz.id, 'Aziza', 10);
    api.editMessageText.mockRejectedValueOnce(
      new GrammyError(
        'x',
        { ok: false, error_code: 400, description: 'Bad Request: message to edit not found' },
        'editMessageText',
        {},
      ),
    );
    expect(await posts.refresh(new Date(later.getTime() + 200_000))).toEqual({
      edited: 0,
      stopped: 1,
    });
    const row = await prisma.channelPost.findFirstOrThrow();
    expect(row.status).toBe('broken');
    expect(row.lastError).toContain('not found');
  });

  it('a 429 ends the run and the author can stop a post', async () => {
    const a = await telegramUser(1001);
    const quiz = await quizFor(a);
    const created = await http()
      .post('/api/v1/channel-posts')
      .set(as(a))
      .send({ channel: '@my_channel', quizPublicId: 'ChanQuiz01' })
      .expect(201);
    await answer(quiz.id, 'Dilnoza', 9);
    api.editMessageText.mockRejectedValueOnce(
      new GrammyError(
        'x',
        {
          ok: false,
          error_code: 429,
          description: 'Too Many Requests',
          parameters: { retry_after: 5 },
        },
        'editMessageText',
        {},
      ),
    );
    expect(await posts.refresh(new Date(Date.now() + 120_000))).toEqual({ edited: 0, stopped: 0 });
    expect((await prisma.channelPost.findFirstOrThrow()).status).toBe('active');

    const other = await telegramUser(1002);
    await http().delete(`/api/v1/channel-posts/${created.body.id}`).set(as(other)).expect(404);
    await http().delete(`/api/v1/channel-posts/${created.body.id}`).set(as(a)).expect(200);
    api.editMessageText.mockClear();
    expect(await posts.refresh(new Date(Date.now() + 300_000))).toEqual({ edited: 0, stopped: 0 });
    expect(api.editMessageText).not.toHaveBeenCalled();
  });
});
