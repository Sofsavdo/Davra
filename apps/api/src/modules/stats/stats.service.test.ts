import { describe, expect, it, vi } from 'vitest';
import { StatsService } from './stats.service';

function fakePrisma() {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((r) => (release = r));
  const count = vi.fn(async () => {
    await gate;
    return 2_000_000;
  });
  const prisma = {
    user: { count },
    quizAnswer: { findMany: vi.fn(async () => []) },
  };
  return { prisma, count, release: () => release() };
}

describe('public stats', () => {
  it('shares one count between concurrent requests and never makes a request wait on a refresh', async () => {
    const { prisma, count, release } = fakePrisma();
    const stats = new StatsService(prisma as never);
    const first = [stats.publicStats(0), stats.publicStats(1), stats.publicStats(2)];
    release();
    const values = await Promise.all(first);
    expect(values.every((v) => v.players === 2_000_000)).toBe(true);
    expect(count).toHaveBeenCalledTimes(2); // players + fromInstagram, once

    // Past the TTL the old value comes back at once while one refresh runs behind it.
    const stale = await stats.publicStats(120_000);
    expect(stale.players).toBe(2_000_000);
    expect(count).toHaveBeenCalledTimes(4);
  });
});
