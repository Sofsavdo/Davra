import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type INestApplication } from '@nestjs/common';
import { Redis } from 'ioredis';
import { generateSync } from 'otplib';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/modules/admin/password';
import { PrismaService } from '../src/prisma/prisma.service';
import { REDIS } from '../src/redis/redis.module';
import { seedAdmin } from '../src/seed/seed-admin';
import { createTestApp, resetState } from './helpers/app';

const PASSWORD = 'Test-Password-123';
const dir = mkdtempSync(join(tmpdir(), 'davra-uploads-'));
process.env.UPLOAD_DIR = dir;

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(64, 1),
]);
const PDF = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(64, 2)]);

describe('Creative image and contract uploads (Q61, TZ 5.4)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: Redis;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    redis = app.get<Redis>(REDIS);
  });
  beforeEach(async () => {
    await resetState(app);
    await seedAdmin(prisma);
  });
  afterAll(async () => {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const signInAs = async (email: string, roleCode: string, sponsorId?: string) => {
    const role = await prisma.role.findUniqueOrThrow({ where: { code: roleCode } });
    await prisma.adminUser.create({
      data: {
        email,
        displayName: roleCode,
        passwordHash: await hashPassword(PASSWORD),
        sponsorId,
        roles: { create: [{ roleId: role.id }] },
      },
    });
    const first = await http()
      .post('/api/v1/admin/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    const keys = await redis.keys('admin:totp:*');
    if (keys.length > 0) await redis.del(...keys);
    const verified = await http()
      .post('/api/v1/admin/auth/verify')
      .send({
        challenge: first.body.challenge,
        code: generateSync({ secret: first.body.enroll.secret }),
      })
      .expect(200);
    return (verified.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;
  };

  const sponsor = (name: string) =>
    prisma.sponsor.create({
      data: {
        name,
        contactName: 'A',
        phone: '+998901234567',
        email: `${name}@x.test`,
        status: 'approved',
      },
    });

  const upload = (cookie: string, path: string, body: Buffer, type = 'application/octet-stream') =>
    http()
      .post(`/api/v1/${path}`)
      .set('Cookie', cookie)
      .set('X-Davra-Admin', '1')
      .set('Content-Type', type)
      .send(body);

  it('a sponsor uploads an image that anyone can view; the bytes are checked, not the name', async () => {
    const s = await sponsor('one');
    const cookie = await signInAs('m@one.test', 'sponsor_manager', s.id);
    const ok = await upload(
      cookie,
      'cabinet/uploads/creative?filename=logo.png',
      PNG,
      'image/png',
    ).expect(201);
    expect(ok.body).toMatchObject({ mime: 'image/png', size: PNG.length });

    const shown = await http().get(ok.body.url).expect(200);
    expect(shown.headers['content-type']).toBe('image/png');
    expect(shown.headers['content-security-policy']).toContain('sandbox');
    expect(shown.body).toEqual(PNG);

    // Wrong content behind a friendly name, a PDF as an image, an empty body, too large, SVG.
    await upload(
      cookie,
      'cabinet/uploads/creative?filename=a.png',
      Buffer.from('<script>alert(1)</script>'.padEnd(40, ' ')),
    ).expect(400);
    await upload(cookie, 'cabinet/uploads/creative', PDF).expect(400);
    await upload(cookie, 'cabinet/uploads/creative', Buffer.alloc(0)).expect(400);
    await upload(
      cookie,
      'cabinet/uploads/creative',
      Buffer.concat([PNG, Buffer.alloc(3 * 1024 * 1024)]),
    ).expect(413);
    await upload(
      cookie,
      'cabinet/uploads/creative',
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
    ).expect(400);
  });

  it('a campaign may use only the sponsor’s own image', async () => {
    const mine = await sponsor('mine');
    const other = await sponsor('other');
    const mineCookie = await signInAs('m@mine.test', 'sponsor_manager', mine.id);
    const otherCookie = await signInAs('m@other.test', 'sponsor_manager', other.id);
    const boss = await signInAs('boss@davra.test', 'super_admin');
    await http()
      .put('/api/v1/admin/price-list/ad_slot')
      .set('Cookie', boss)
      .set('X-Davra-Admin', '1')
      .send({ unit: 'per_1000', unitPriceUzs: 20000, minQuantity: 1000 })
      .expect(200);
    const image = await upload(otherCookie, 'cabinet/uploads/creative', PNG).expect(201);

    const body = (imageUrl: string) => ({
      format: 'ad_slot',
      name: 'Banner',
      quantity: 5000,
      startsAt: new Date(Date.now() + 2 * 86_400_000).toISOString(),
      endsAt: new Date(Date.now() + 9 * 86_400_000).toISOString(),
      audience: { langs: ['uz'] },
      creative: { title: 'Sellzen', text: 'Mahsulotlar arzon', imageUrl },
    });
    const create = (imageUrl: string) =>
      http()
        .post('/api/v1/cabinet/campaigns')
        .set('Cookie', mineCookie)
        .set('X-Davra-Admin', '1')
        .send(body(imageUrl));

    await create(image.body.url).expect(400);
    const own = await upload(mineCookie, 'cabinet/uploads/creative', PNG).expect(201);
    await create(own.body.url).expect(201);
    await create('https://cdn.example.test/a.png').expect(201);
    await create('javascript:alert(1)').expect(400);
  });

  it('staff attach a PDF contract; it is never public and only staff or the owner download it', async () => {
    const s = await sponsor('c1');
    const other = await sponsor('c2');
    const boss = await signInAs('boss@davra.test', 'super_admin');
    const owner = await signInAs('m@c1.test', 'sponsor_manager', s.id);
    const stranger = await signInAs('m@c2.test', 'sponsor_manager', other.id);

    await upload(
      boss,
      `admin/sponsors/${s.id}/contract?filename=contract.pdf`,
      Buffer.from(PNG),
    ).expect(400);
    const done = await upload(
      boss,
      `admin/sponsors/${s.id}/contract?filename=contract.pdf`,
      PDF,
      'application/pdf',
    ).expect(201);
    expect((await prisma.sponsor.findUniqueOrThrow({ where: { id: s.id } })).contractFile).toBe(
      `upload:${done.body.id}`,
    );
    expect(await prisma.auditLog.count({ where: { action: 'sponsor.contract_upload' } })).toBe(1);

    await http().get(`/api/v1/uploads/${done.body.id}`).expect(404);
    const file = await http()
      .get(`/api/v1/admin/uploads/${done.body.id}`)
      .set('Cookie', owner)
      .expect(200);
    expect(file.headers['content-disposition']).toContain('attachment');
    await http().get(`/api/v1/admin/uploads/${done.body.id}`).set('Cookie', boss).expect(200);
    await http().get(`/api/v1/admin/uploads/${done.body.id}`).set('Cookie', stranger).expect(404);
    // A sponsor cannot upload a contract.
    await upload(owner, `admin/sponsors/${s.id}/contract`, PDF).expect(403);
  });
});
