import { type INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { QuestionQualityService } from '../src/modules/biz/question-quality.service';
import { UserMergeService } from '../src/modules/users/user-merge.service';
import { StatsService } from '../src/modules/stats/stats.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { seedBiz } from '../src/seed/seed-biz';
import { createTestApp, resetState } from './helpers/app';

interface Guest {
  id: string;
  publicId: string;
  token: string;
}

interface AuthorQuiz {
  publicId: string;
  status: string;
  questionCount: number;
  questions: { position: number; section: string; text: string; authorChoice: number | null }[];
  progress: {
    tier: string;
    friendsAnswered: number;
    nextTier: string | null;
    remaining: number | null;
  };
}

describe('BIZ friendship test (TZ 4.1, 2.2)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  const auth = (g: Guest) => ({ Authorization: `Bearer ${g.token}` });

  const guest = async (
    name: string,
    extra: Record<string, unknown> = { ageGroup: '18_plus' },
  ): Promise<Guest> => {
    const res = await http()
      .post('/api/v1/auth/guest')
      .send({ name, acceptTerms: true, deviceId: randomUUID(), ...extra })
      .expect(200);
    return { id: res.body.user.id, publicId: res.body.user.publicId, token: res.body.accessToken };
  };

  /** Creates and publishes a quiz where the author always picks `pick(position)`. */
  const publishedQuiz = async (
    author: Guest,
    count = 10,
    pick = (p: number) => p % 4,
  ): Promise<AuthorQuiz> => {
    const created = await http()
      .post('/api/v1/quizzes')
      .set(auth(author))
      .send({ questionCount: count })
      .expect(201);
    const quiz = created.body as AuthorQuiz;
    for (const q of quiz.questions) {
      await http()
        .put(`/api/v1/quizzes/${quiz.publicId}/questions/${q.position}/choice`)
        .set(auth(author))
        .send({ choice: pick(q.position) })
        .expect(200);
    }
    const published = await http()
      .post(`/api/v1/quizzes/${quiz.publicId}/publish`)
      .set(auth(author))
      .expect(200);
    return published.body as AuthorQuiz;
  };

  const answer = (
    friend: Guest,
    publicId: string,
    choices: number[],
    extra: Record<string, unknown> = {},
  ) =>
    http()
      .post(`/api/v1/quizzes/${publicId}/answers`)
      .set(auth(friend))
      .send({ choices, ...extra });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await resetState(app);
    await seedBiz(prisma);
    // Make one season active regardless of the calendar.
    const now = Date.now();
    await prisma.season.update({
      where: { code: 'new_year_2027' },
      data: { startsAt: new Date(now - 86_400_000), endsAt: new Date(now + 86_400_000) },
    });
    await prisma.season.update({
      where: { code: 'navruz_2027' },
      data: { startsAt: new Date(now + 10 * 86_400_000), endsAt: new Date(now + 20 * 86_400_000) },
    });
  });
  afterAll(() => app.close());

  describe('creating', () => {
    it('tells the web which bot address share links use (TZ 3.2)', async () => {
      const res = await http().get('/api/v1/share/config').expect(200);
      expect(res.body).toEqual({ bot: expect.any(String), mainApp: false });
      expect(res.headers['cache-control']).toContain('max-age=300');
    });

    it('builds a quiz of 2 seasonal + 8 daily questions in the author language', async () => {
      const author = await guest('Malika', { ageGroup: '16_17', lang: 'ru' });
      const res = await http()
        .post('/api/v1/quizzes')
        .set(auth(author))
        .send({ questionCount: 10 })
        .expect(201);
      const quiz = res.body as AuthorQuiz;
      expect(quiz.status).toBe('draft');
      expect(quiz.questions).toHaveLength(10);
      expect(quiz.questions.filter((q) => q.section === 'seasonal')).toHaveLength(2);
      expect(new Set(quiz.questions.map((q) => q.text)).size).toBe(10);
      const row = await prisma.quiz.findUniqueOrThrow({ where: { publicId: quiz.publicId } });
      expect(row.lang).toBe('ru');
    });

    it('accepts 10–30 and rejects other counts', async () => {
      const author = await guest('Aziz');
      await http()
        .post('/api/v1/quizzes')
        .set(auth(author))
        .send({ questionCount: 30 })
        .expect(201);
      await http().post('/api/v1/quizzes').set(auth(author)).send({ questionCount: 9 }).expect(400);
      await http()
        .post('/api/v1/quizzes')
        .set(auth(author))
        .send({ questionCount: 31 })
        .expect(400);
    });

    it('asks for the age group before creating own content (Q31)', async () => {
      const author = await guest('Bobur', {});
      const res = await http()
        .post('/api/v1/quizzes')
        .set(auth(author))
        .send({ questionCount: 10 })
        .expect(409);
      expect(res.body.error.code).toBe('AGE_GROUP_REQUIRED');
    });

    it('replaces a question from the same section and clears the choice', async () => {
      const author = await guest('Dilnoza');
      const quiz = (
        await http()
          .post('/api/v1/quizzes')
          .set(auth(author))
          .send({ questionCount: 10 })
          .expect(201)
      ).body as AuthorQuiz;
      const daily = quiz.questions.find((q) => q.section !== 'seasonal')!;
      await http()
        .put(`/api/v1/quizzes/${quiz.publicId}/questions/${daily.position}/choice`)
        .set(auth(author))
        .send({ choice: 2 })
        .expect(200);
      const res = await http()
        .post(`/api/v1/quizzes/${quiz.publicId}/questions/${daily.position}/replace`)
        .set(auth(author))
        .expect(200);
      const replaced = (res.body as AuthorQuiz).questions.find(
        (q) => q.position === daily.position,
      )!;
      expect(replaced.text).not.toBe(daily.text);
      expect(replaced.section).toBe(daily.section);
      expect(replaced.authorChoice).toBeNull();
    });

    it('cannot publish until every question is answered, and only the author can edit', async () => {
      const author = await guest('Eldor');
      const stranger = await guest('Farrux');
      const quiz = (
        await http()
          .post('/api/v1/quizzes')
          .set(auth(author))
          .send({ questionCount: 10 })
          .expect(201)
      ).body as AuthorQuiz;
      const res = await http()
        .post(`/api/v1/quizzes/${quiz.publicId}/publish`)
        .set(auth(author))
        .expect(409);
      expect(res.body.error.code).toBe('QUIZ_INCOMPLETE');
      await http().get(`/api/v1/quizzes/${quiz.publicId}/edit`).set(auth(stranger)).expect(404);
      await http()
        .put(`/api/v1/quizzes/${quiz.publicId}/questions/0/choice`)
        .set(auth(stranger))
        .send({ choice: 1 })
        .expect(404);
      // Drafts are invisible to everybody else.
      await http().get(`/api/v1/quizzes/${quiz.publicId}`).expect(404);
    });

    it('counts author picks per option on publish (quality baseline)', async () => {
      const author = await guest('Gulnora');
      const quiz = await publishedQuiz(author, 10, () => 3);
      const row = await prisma.quiz.findUniqueOrThrow({
        where: { publicId: quiz.publicId },
        include: { questions: { include: { question: true } } },
      });
      for (const q of row.questions) expect(q.question.authorPicks).toEqual([0, 0, 0, 1]);
    });
  });

  describe('answering', () => {
    it('is public without login and never exposes the correct answers (contract)', async () => {
      const author = await guest('Hilola');
      const quiz = await publishedQuiz(author);
      const res = await http().get(`/api/v1/quizzes/${quiz.publicId}`).expect(200);
      expect(res.body).toMatchObject({
        authorName: 'Hilola',
        questionCount: 10,
        isAuthor: false,
        myResult: null,
      });
      expect(res.body.questions).toHaveLength(10);
      // A friend can write a secret letter to the author straight after the result (TZ 4.2).
      const box = await http().get('/api/v1/letter-boxes/me').set(auth(author)).expect(200);
      expect(res.body.authorLetterBoxId).toBe(box.body.publicId);
      expect(res.body.questions[0].options).toHaveLength(4);
      const body = JSON.stringify(res.body);
      expect(body).not.toMatch(/authorChoice|choice|correct|authorPicks/i);
      // An invalid token never blocks the public page.
      await http()
        .get(`/api/v1/quizzes/${quiz.publicId}`)
        .set('Authorization', 'Bearer nope')
        .expect(200);
    });

    it('scores on the server, allows one attempt and forbids the author', async () => {
      const author = await guest('Iroda');
      const quiz = await publishedQuiz(author);
      const friend = await guest('Jasur', {});
      const correct = Array.from({ length: 10 }, (_, p) => p % 4);
      const choices = correct.map((c, i) => (i < 7 ? c : (c + 1) % 4));

      const res = await answer(friend, quiz.publicId, choices).expect(200);
      expect(res.body).toEqual({
        score: 7,
        total: 10,
        rank: 1,
        authorName: 'Iroda',
        friendsAnswered: 1,
      });
      expect(JSON.stringify(res.body)).not.toMatch(/choice|correct/i);

      const again = await answer(friend, quiz.publicId, correct).expect(409);
      expect(again.body.error.code).toBe('ALREADY_ANSWERED');
      const own = await answer(author, quiz.publicId, correct).expect(403);
      expect(own.body.error.code).toBe('OWN_QUIZ');
      const short = await answer(
        await guest('Kamola', {}),
        quiz.publicId,
        correct.slice(0, 9).concat([0, 0]),
      ).expect(409);
      expect(short.body.error.code).toBe('ANSWER_COUNT_MISMATCH');

      const view = await http()
        .get(`/api/v1/quizzes/${quiz.publicId}`)
        .set(auth(friend))
        .expect(200);
      expect(view.body.myResult).toEqual({ score: 7, total: 10, rank: 1 });
    });

    it('ranks by score, ties by answer time, and reports friend tiers', async () => {
      const author = await guest('Laylo');
      const quiz = await publishedQuiz(author);
      const correct = Array.from({ length: 10 }, (_, p) => p % 4);
      const wrongN = (n: number) => correct.map((c, i) => (i < n ? (c + 1) % 4 : c));
      const friends = await Promise.all(['A', 'B', 'C'].map((n) => guest(n, {})));
      await answer(friends[0]!, quiz.publicId, wrongN(5)).expect(200); // 5
      await answer(friends[1]!, quiz.publicId, wrongN(0)).expect(200); // 10
      const third = await answer(friends[2]!, quiz.publicId, wrongN(5)).expect(200); // 5, later
      expect(third.body.rank).toBe(3);

      const board = await http()
        .get(`/api/v1/quizzes/${quiz.publicId}/leaderboard`)
        .set(auth(friends[2]!))
        .expect(200);
      expect(
        board.body.entries.map((e: { displayName: string; score: number; isMe: boolean }) => [
          e.displayName,
          e.score,
          e.isMe,
        ]),
      ).toEqual([
        ['B', 10, false],
        ['A', 5, false],
        ['C', 5, true],
      ]);

      const mine = await http().get('/api/v1/me/quizzes').set(auth(author)).expect(200);
      expect(mine.body[0].progress).toEqual({
        tier: 'silver',
        friendsAnswered: 3,
        nextTier: 'gold',
        remaining: 7,
      });
    });

    it('updates question statistics and records ref/src in share events (13.1.6)', async () => {
      const author = await guest('Madina');
      const quiz = await publishedQuiz(author);
      const friend = await guest('Nodir', {});
      const correct = Array.from({ length: 10 }, (_, p) => p % 4);
      await answer(friend, quiz.publicId, correct, {
        ref: author.publicId,
        src: 'instagram',
      }).expect(200);

      const stats = await prisma.bizQuestion.aggregate({
        where: { quizQuestions: { some: { quiz: { publicId: quiz.publicId } } } },
        _sum: { friendAnswers: true, friendCorrect: true },
      });
      expect(stats._sum).toEqual({ friendAnswers: 10, friendCorrect: 10 });

      await http()
        .post('/api/v1/share-events')
        .send({
          objectType: 'quiz',
          objectId: quiz.publicId,
          event: 'open',
          ref: author.publicId,
          src: 'instagram',
        })
        .expect(204);
      const events = await prisma.shareEvent.findMany({
        where: { objectId: quiz.publicId },
        orderBy: { createdAt: 'asc' },
      });
      expect(events.map((e) => e.event)).toEqual(['create', 'publish', 'answer', 'open']);
      const answered = events.find((e) => e.event === 'answer')!;
      expect(answered).toMatchObject({ refUserId: author.id, src: 'instagram', userId: friend.id });
      await http()
        .post('/api/v1/share-events')
        .send({ objectType: 'quiz', objectId: quiz.publicId, event: 'answer' })
        .expect(400);
    });
    it('takes many friends answering one quiz at once without losing a count', async () => {
      const author = await guest('Viral');
      const quiz = await publishedQuiz(author);
      const friends = await Promise.all(Array.from({ length: 12 }, (_, i) => guest(`F${i}`, {})));
      const results = await Promise.all(
        friends.map((f, i) =>
          answer(
            f,
            quiz.publicId,
            Array.from({ length: 10 }, (_, p) => (p + i) % 4),
          ),
        ),
      );
      expect(results.map((r) => r.status)).toEqual(friends.map(() => 200));
      expect(Math.max(...results.map((r) => r.body.friendsAnswered as number))).toBe(12);
      const stored = await prisma.quiz.findUnique({ where: { publicId: quiz.publicId } });
      expect(stored?.friendsAnswered).toBe(12);
      const stats = await prisma.bizQuestion.aggregate({
        where: { quizQuestions: { some: { quiz: { publicId: quiz.publicId } } } },
        _sum: { friendAnswers: true },
      });
      expect(stats._sum.friendAnswers).toBe(12 * 10);
    });
  });

  describe('device answer limit (TZ 7.5)', () => {
    it('requires Telegram after the limit from one device, never before', async () => {
      const author = await guest('Zuhra');
      const quiz = await publishedQuiz(author);
      const choices = Array.from({ length: 10 }, (_, p) => p % 4);
      const device = 'shared-device-0001';
      for (let i = 0; i < 3; i += 1) {
        await answer(await guest(`Mehmon${i}`, {}), quiz.publicId, choices, {
          deviceId: device,
        }).expect(200);
      }
      const blocked = await answer(await guest('Mehmon3', {}), quiz.publicId, choices, {
        deviceId: device,
      }).expect(403);
      expect(blocked.body.error.code).toBe('TELEGRAM_REQUIRED');
      // Another device is not affected.
      await answer(await guest('Boshqa', {}), quiz.publicId, choices, {
        deviceId: 'other-device-0002',
      }).expect(200);
      // A Telegram-verified person passes from the same device.
      const verified = await guest('Tasdiqlangan', {});
      await prisma.user.update({ where: { id: verified.id }, data: { isTelegramVerified: true } });
      await answer(verified, quiz.publicId, choices, { deviceId: device }).expect(200);
    });
  });

  describe('public social proof (TZ 2.2)', () => {
    it('exposes counters and the latest players without any private data', async () => {
      const author = await guest('Sevara');
      const quiz = await publishedQuiz(author);
      const friend = await guest('Timur', { src: 'instagram' });
      await answer(
        friend,
        quiz.publicId,
        Array.from({ length: 10 }, (_, p) => p % 4),
      ).expect(200);
      app.get(StatsService).invalidate();
      const res = await http().get('/api/v1/stats/public').expect(200);
      expect(res.body.players).toBeGreaterThanOrEqual(2);
      expect(res.body.recent[0].name).toBe('Timur');
      expect(Object.keys(res.body.recent[0]).sort()).toEqual(['at', 'name']);
    });
  });

  describe('author changes', () => {
    it('rescores friends when the author changes an answer (TZ 4.1)', async () => {
      const author = await guest('Oybek');
      const quiz = await publishedQuiz(author, 10, () => 0);
      const friend = await guest('Pari', {});
      const choices = [1, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      expect((await answer(friend, quiz.publicId, choices).expect(200)).body.score).toBe(9);

      await http()
        .put(`/api/v1/quizzes/${quiz.publicId}/questions/0/choice`)
        .set(auth(author))
        .send({ choice: 1 })
        .expect(200);
      const view = await http()
        .get(`/api/v1/quizzes/${quiz.publicId}`)
        .set(auth(friend))
        .expect(200);
      expect(view.body.myResult.score).toBe(10);

      const q0 = await prisma.quizQuestion.findFirstOrThrow({
        where: { quiz: { publicId: quiz.publicId }, position: 0 },
        include: { question: true },
      });
      expect(q0.question.authorPicks).toEqual([0, 1, 0, 0]);
      expect(q0.question.friendCorrect).toBe(1);
    });

    it('soft-deletes a quiz', async () => {
      const author = await guest('Qodir');
      const quiz = await publishedQuiz(author);
      await http().delete(`/api/v1/quizzes/${quiz.publicId}`).set(auth(author)).expect(204);
      await http().get(`/api/v1/quizzes/${quiz.publicId}`).expect(404);
      expect((await http().get('/api/v1/me/quizzes').set(auth(author)).expect(200)).body).toEqual(
        [],
      );
    });
  });

  it('is documented in OpenAPI', async () => {
    const res = await http().get('/api/docs-json').expect(200);
    const paths = Object.keys(res.body.paths as Record<string, unknown>);
    expect(paths).toEqual(
      expect.arrayContaining([
        '/api/v1/quizzes',
        '/api/v1/quizzes/{publicId}',
        '/api/v1/quizzes/{publicId}/answers',
        '/api/v1/quizzes/{publicId}/leaderboard',
        '/api/v1/me/quizzes',
        '/api/v1/share-events',
      ]),
    );
  });

  describe('quality job (TZ 4.1)', () => {
    it('retires predictable questions and keeps them in existing quizzes', async () => {
      const author = await guest('Rano');
      const quiz = await publishedQuiz(author);
      const used = await prisma.quizQuestion.findFirstOrThrow({
        where: { quiz: { publicId: quiz.publicId } },
      });
      await prisma.bizQuestion.update({
        where: { id: used.questionId },
        data: { authorPicks: [90, 5, 3, 2], friendAnswers: 300, friendCorrect: 280 },
      });
      const result = await app.get(QuestionQualityService).run();
      expect(result.retired).toBe(1);
      const retired = await prisma.bizQuestion.findUniqueOrThrow({
        where: { id: used.questionId },
      });
      expect(retired).toMatchObject({ status: 'retired', retiredReason: 'retire_predictable' });
      // Still part of the old quiz.
      const view = await http().get(`/api/v1/quizzes/${quiz.publicId}`).expect(200);
      expect(view.body.questions).toHaveLength(10);
    });
  });

  describe('merge (TZ 3.1)', () => {
    it('moves quizzes and answers to the surviving profile', async () => {
      const author = await guest('Sardor');
      const quiz = await publishedQuiz(author);
      const friend = await guest('Tohir', {});
      await answer(friend, quiz.publicId, Array(10).fill(0)).expect(200);
      const target = await guest('Umid');
      await prisma.$transaction((tx) => app.get(UserMergeService).merge(tx, friend.id, target.id));
      const moved = await prisma.quizAnswer.findMany({
        where: { quiz: { publicId: quiz.publicId } },
      });
      expect(moved.map((a) => a.userId)).toEqual([target.id]);
    });
  });
});
