// Development seed. Idempotent: safe to run many times.
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import { seedBiz } from './seed-biz';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function main(): Promise<void> {
  await prisma.systemSetting.upsert({
    where: { key: 'platform.name' },
    create: { key: 'platform.name', value: 'Davra' },
    update: {},
  });
  const questions = await seedBiz(prisma);
  console.warn(`seed: ${questions} BIZ questions`);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
