import { type INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LettersDailyService } from '../src/modules/letters/letters-daily.service';
import { tashkentDayStart } from '../src/modules/letters/letter-unlock';
import { ModerationService } from '../src/modules/moderation/moderation.service';
import { ContentClassifier } from '../src/modules/moderation/content-classifier';
import { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetState } from './helpers/app';

interface Guest {
  id: string;
  publicId: string;
  token: string;
}

describe('Secret letters and moderation (TZ 4.2, 7.1, 7.2)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  const auth = (g: Guest) => ({ Authorization: `Bearer ${g.token}` });

  const guest = async (name: string): Promise<Guest> => {
    const res = await http()
      .post('/api/v1/auth/guest')
      .send({ name, acceptTerms: true, deviceId: randomUUID(), ageGroup: '18_plus' })
      .expect(200);
    return { id: res.body.user.id, publicId: res.body.user.publicId, token: res.body.accessToken };
  };

  const boxOf = async (owner: Guest): Promise<string> => {
    const res = await http().get('/api/v1/letter-boxes/me').set(auth(owner)).expect(200);
    return res.body.publicId as string;
  };

  const write = (author: Guest, box: string, body: string, anonymous = true) =>
    http().post(`/api/v1/letter-boxes/${box}/letters`).set(auth(author)).send({ body, anonymous });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });
  beforeEach(async () => {
    await resetState(app);
  });
  afterAll(() => app.close());

  describe('writing', () => {
    it('lets a guest write to a box straight from the link', async () => {
      const owner = await guest('Owner');
      const friend = await guest('Friend');
      const box = await boxOf(owner);
      const pub = await http().get(`/api/v1/letter-boxes/${box}`).expect(200);
      expect(pub.body.ownerName).toBe('Owner');
      await write(friend, box, 'You are a great friend and I like you', false).expect(201);
      const inbox = await http().get('/api/v1/me/letters').set(auth(owner)).expect(200);
      expect(inbox.body.letters).toHaveLength(1);
    });

    it('tells the owner a letter arrived, without the text or the author', async () => {
      const owner = await guest('Owner');
      const friend = await guest('Friend');
      const box = await boxOf(owner);
      await write(friend, box, 'A secret hello that nobody should read yet').expect(201);
      const rows = await prisma.notification.findMany({
        where: { userId: owner.id, kind: 'letter_received' },
      });
      expect(rows).toHaveLength(1);
      expect(JSON.stringify(rows[0]!.payload)).toBe('{}');
    });

    it('rejects rude text with a reason and own box', async () => {
      const owner = await guest('Owner');
      const friend = await guest('Friend');
      const box = await boxOf(owner);
      const rude = await write(friend, box, 'х у й тебе').expect(400);
      expect(rude.body.error.code).toBe('LETTER_REJECTED');
      expect(rude.body.error.details.reasons.length).toBeGreaterThan(0);
      const own = await write(owner, box, 'Hello myself, how are you').expect(403);
      expect(own.body.error.code).toBe('OWN_LETTER_BOX');
    });

    it('limits letters per box per day and repeated text', async () => {
      const owner = await guest('Owner');
      const friend = await guest('Friend');
      const box = await boxOf(owner);
      await write(friend, box, 'First kind letter for you').expect(201);
      const dup = await write(friend, box, 'First kind letter for you').expect(400);
      expect(dup.body.error.details.reasons).toContain('spam');
      await write(friend, box, 'Second kind letter for you').expect(201);
      await write(friend, box, 'Third kind letter for you').expect(201);
      const over = await write(friend, box, 'Fourth kind letter for you').expect(429);
      expect(over.body.error.code).toBe('LETTER_LIMIT');
    });

    it('honours signed-only and telegram-only settings', async () => {
      const owner = await guest('Owner');
      const friend = await guest('Friend');
      const box = await boxOf(owner);
      await http()
        .put('/api/v1/letter-boxes/me')
        .set(auth(owner))
        .send({ unlockRule: 'weekly', signedOnly: true, telegramOnly: false })
        .expect(200);
      const anon = await write(friend, box, 'Anonymous hello to you').expect(409);
      expect(anon.body.error.code).toBe('SIGNED_ONLY');
      await write(friend, box, 'Signed hello to you', false).expect(201);
      await http()
        .put('/api/v1/letter-boxes/me')
        .set(auth(owner))
        .send({ unlockRule: 'weekly', signedOnly: false, telegramOnly: true })
        .expect(200);
      const tg = await write(friend, box, 'Another hello to you').expect(403);
      expect(tg.body.error.code).toBe('TELEGRAM_REQUIRED');
    });
  });

  describe('unlocking', () => {
    it('keeps a locked letter hidden except revealed words', async () => {
      const owner = await guest('Owner');
      const friend = await guest('Friend');
      const box = await boxOf(owner);
      await write(friend, box, 'Secret words that stay hidden for now').expect(201);
      const inbox = await http().get('/api/v1/me/letters').set(auth(owner)).expect(200);
      const letter = inbox.body.letters[0];
      expect(letter.state).toBe('locked');
      expect(letter.body).toBeNull();
      expect(letter.authorName).toBeNull();
      expect(JSON.stringify(inbox.body)).not.toContain('Secret words');
      // Two Tashkent days later the daily reveal exposes two words.
      await prisma.letter.updateMany({
        data: {
          createdAt: new Date(tashkentDayStart(new Date()).getTime() - 2 * 86_400_000 + 3_600_000),
        },
      });
      const later = await http().get('/api/v1/me/letters').set(auth(owner)).expect(200);
      const revealed = (later.body.letters[0].words as (string | null)[]).filter(Boolean);
      expect(revealed.length).toBe(2);
    });

    it('every letter opens on the app-wide letter day; the owner cannot pick a date', async () => {
      const owner = await guest('Owner');
      const friend = await guest('Friend');
      const box = await boxOf(owner);
      // a legacy client still sending a rule is accepted and ignored
      await http()
        .put('/api/v1/letter-boxes/me')
        .set(auth(owner))
        .send({
          unlockRule: 'date',
          unlockAt: new Date(Date.now() - 86_400_000).toISOString(),
          signedOnly: false,
          telegramOnly: false,
        })
        .expect(200);
      await write(friend, box, 'Happy birthday dear friend').expect(201);
      const locked = await http().get('/api/v1/me/letters').set(auth(owner)).expect(200);
      const day = new Date(locked.body.nextOpenAt);
      expect(day.getTime()).toBeGreaterThan(Date.now());
      // Sunday 21:00 Tashkent
      expect(new Date(day.getTime() + 5 * 3600_000).getUTCDay()).toBe(0);
      expect(new Date(day.getTime() + 5 * 3600_000).getUTCHours()).toBe(21);
      expect(locked.body.letters[0].state).toBe('locked');
      expect(locked.body.letters[0].opensAt).toBe(locked.body.nextOpenAt);

      await prisma.letter.updateMany({ data: { opensAt: new Date(Date.now() - 1000) } });
      const inbox = await http().get('/api/v1/me/letters').set(auth(owner)).expect(200);
      expect(inbox.body.letters[0].state).toBe('open');
      expect(inbox.body.letters[0].body).toBe('Happy birthday dear friend');
    });

    it('notifies owners with waiting locked letters in the daily job', async () => {
      const owner = await guest('Owner');
      const friend = await guest('Friend');
      await write(friend, await boxOf(owner), 'A waiting letter with many words inside').expect(
        201,
      );
      await prisma.letter.updateMany({
        data: { createdAt: new Date(Date.now() - 1.5 * 86_400_000) },
      });
      const notified = await app.get(LettersDailyService).run();
      expect(notified).toBe(1);
    });
  });

  describe('blocks, reports and moderation', () => {
    it('hides blocked authors without telling the sender why', async () => {
      const owner = await guest('Owner');
      const friend = await guest('Friend');
      const box = await boxOf(owner);
      await write(friend, box, 'Hello there my friend').expect(201);
      const inbox = await http().get('/api/v1/me/letters').set(auth(owner)).expect(200);
      await http()
        .post(`/api/v1/me/letters/${inbox.body.letters[0].id}/block-author`)
        .set(auth(owner))
        .expect(204);
      const after = await http().get('/api/v1/me/letters').set(auth(owner)).expect(200);
      expect(after.body.letters).toHaveLength(0);
      const denied = await write(friend, box, 'Hello again my friend').expect(403);
      expect(denied.body.error.code).toBe('LETTER_NOT_ALLOWED');
    });

    it('blocks and unblocks by public id', async () => {
      const a = await guest('A');
      const b = await guest('B');
      await http().post('/api/v1/blocks').set(auth(a)).send({ publicId: b.publicId }).expect(204);
      const list = await http().get('/api/v1/blocks').set(auth(a)).expect(200);
      expect(list.body).toHaveLength(1);
      await http().delete(`/api/v1/blocks/${b.publicId}`).set(auth(a)).expect(204);
      const empty = await http().get('/api/v1/blocks').set(auth(a)).expect(200);
      expect(empty.body).toHaveLength(0);
    });

    it('auto-hides a letter after 3 distinct reports and ignores repeats', async () => {
      const owner = await guest('Owner');
      const friend = await guest('Friend');
      await write(friend, await boxOf(owner), 'Hello there my friend').expect(201);
      const letter = await prisma.letter.findFirstOrThrow();
      const moderation = app.get(ModerationService);
      const reporters = [await guest('R1'), await guest('R2'), await guest('R3')];
      const r1 = await moderation.report(reporters[0]!.id, 'letter', letter.id, 'abuse');
      await moderation.report(reporters[0]!.id, 'letter', letter.id, 'abuse');
      await moderation.report(reporters[1]!.id, 'letter', letter.id, 'abuse');
      expect(r1.hidden).toBe(false);
      expect((await prisma.letter.findUniqueOrThrow({ where: { id: letter.id } })).status).toBe(
        'visible',
      );
      const r3 = await moderation.report(reporters[2]!.id, 'letter', letter.id, 'abuse');
      expect(r3.hidden).toBe(true);
      expect((await prisma.letter.findUniqueOrThrow({ where: { id: letter.id } })).status).toBe(
        'hidden',
      );
    });

    it('journals a moderator decision and restricts the author', async () => {
      const owner = await guest('Owner');
      const friend = await guest('Friend');
      await write(friend, await boxOf(owner), 'Hello there my friend').expect(201);
      const letter = await prisma.letter.findFirstOrThrow();
      const moderation = app.get(ModerationService);
      await moderation.decideLetter(letter.id, 'restrict_author', 'abusive');
      const actions = await prisma.moderationAction.findMany();
      expect(actions.length).toBeGreaterThan(0);
      const other = await guest('Other');
      const denied = await write(friend, await boxOf(other), 'Hello other friend').expect(403);
      expect(denied.body.error.code).toBe('LETTERS_RESTRICTED');
      await expect(prisma.moderationAction.deleteMany()).rejects.toThrow();
    });

    it('holds high-risk letters for review and shows them to nobody', async () => {
      const owner = await guest('Owner');
      const friend = await guest('Friend');
      const classifier = app.get(ContentClassifier);
      const original = classifier.classify.bind(classifier);
      classifier.classify = async () => ({ risk: 'high', categories: ['threat'] });
      try {
        await write(friend, await boxOf(owner), 'Looks harmless to the filter').expect(201);
      } finally {
        classifier.classify = original;
      }
      const letter = await prisma.letter.findFirstOrThrow();
      expect(letter.status).toBe('held');
      const inbox = await http().get('/api/v1/me/letters').set(auth(owner)).expect(200);
      expect(inbox.body.letters).toHaveLength(0);
      const queue = await app.get(ModerationService).queue(10);
      expect(queue.length).toBe(1);
    });
  });

  describe('reporting quizzes', () => {
    it('hides a quiz after 3 reports', async () => {
      const author = await guest('Author');
      const created = await prisma.quiz.create({
        data: {
          authorId: author.id,
          publicId: 'Qz12345678',
          lang: 'uz',
          status: 'published',
          questionCount: 10,
        },
      });
      const moderation = app.get(ModerationService);
      for (const name of ['R1', 'R2', 'R3']) {
        const r = await guest(name);
        await moderation.report(r.id, 'quiz', created.publicId, 'abuse');
      }
      expect((await prisma.quiz.findUniqueOrThrow({ where: { id: created.id } })).status).toBe(
        'hidden',
      );
    });

    it('exposes POST /quizzes/:id/report and rejects the author', async () => {
      const author = await guest('Author');
      const other = await guest('Other');
      await prisma.quiz.create({
        data: {
          authorId: author.id,
          publicId: 'Qz87654321',
          lang: 'uz',
          status: 'published',
          questionCount: 10,
        },
      });
      await http()
        .post('/api/v1/quizzes/Qz87654321/report')
        .set(auth(author))
        .send({ reason: 'spam' })
        .expect(404);
      await http()
        .post('/api/v1/quizzes/Qz87654321/report')
        .set(auth(other))
        .send({ reason: 'spam' })
        .expect(204);
      expect(await prisma.report.count()).toBe(1);
    });
  });
});
