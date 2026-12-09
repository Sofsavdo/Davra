// Development seed. Idempotent: safe to run many times.
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import { seedAdmin } from './seed-admin';
import { seedBiz } from './seed-biz';
import { seedBlitz } from './seed-blitz';
import { seedCards } from './seed-cards';
import { seedSeasons } from './seed-seasons';
import { seedWordTop } from './seed-word-top';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function main(): Promise<void> {
  await prisma.systemSetting.upsert({
    where: { key: 'platform.name' },
    create: { key: 'platform.name', value: 'Davra' },
    update: {},
  });
  // Production runs this seed before every deploy: it may only add missing rows there, never undo
  // what staff changed in the admin panel. Locally it also corrects text from the code.
  const overwrite = process.env.NODE_ENV !== 'production';
  const questions = await seedBiz(prisma, overwrite);
  console.warn(`seed: ${questions} BIZ questions`);
  console.warn(`seed: ${await seedBlitz(prisma, overwrite)} BLITZ questions`);
  console.warn(`seed: ${await seedWordTop(prisma)} SO'Z TOP rows`);
  console.warn(`seed: ${await seedSeasons(prisma)} seasons`);
  console.warn(`seed: ${await seedCards(prisma)} card templates`);
  const admin = await seedAdmin(prisma, {
    email: process.env.ADMIN_BOOTSTRAP_EMAIL,
    password: process.env.ADMIN_BOOTSTRAP_PASSWORD,
  });
  console.warn(
    `seed: admin roles ready${admin.createdBootstrap ? ', bootstrap Super Admin created' : ''}`,
  );
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
