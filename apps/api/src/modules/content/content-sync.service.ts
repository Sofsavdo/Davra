import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { type PrismaClient } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { seedAdmin } from '../../seed/seed-admin';
import { seedBiz } from '../../seed/seed-biz';
import { seedBlitz } from '../../seed/seed-blitz';
import { seedCards } from '../../seed/seed-cards';
import { seedSeasons } from '../../seed/seed-seasons';
import { seedWordTop } from '../../seed/seed-word-top';

/** Any fixed number: one advisory lock so two replicas never sync at the same time. */
const LOCK_KEY = 7_204_118;

/**
 * Keeps the reference content that ships with the code (BIZ, BLITZ and SO'Z TOP questions, seasons,
 * card templates) and the built-in admin roles in the database. Production depended on the pre-deploy `prisma db seed` step,
 * which did not run reliably, so games answered "not enough questions". Every upsert is idempotent;
 * existing rows are never changed or deleted, so admin edits (question text, season dates) survive a deploy.
 * Runs in the background after start-up, in production only (or when CONTENT_SYNC=on).
 */
@Injectable()
export class ContentSyncService implements OnApplicationBootstrap {
  private readonly log = new Logger(ContentSyncService.name);

  constructor(private readonly prisma: PrismaService) {}

  onApplicationBootstrap(): void {
    const mode = process.env.CONTENT_SYNC;
    const enabled = mode === 'on' || (mode !== 'off' && process.env.NODE_ENV === 'production');
    if (!enabled) return;
    setTimeout(() => void this.sync(), 2_000).unref();
  }

  /** Returns the row counts written, or null when another instance holds the lock. */
  async sync(): Promise<Record<string, number> | null> {
    const rows = await this.prisma.$queryRaw<{ locked: boolean }[]>`
      SELECT pg_try_advisory_lock(${LOCK_KEY}) AS locked`;
    if (!rows[0]?.locked) return null;
    try {
      const db = this.prisma as unknown as PrismaClient;
      // Roles and permissions are kept current; the first Super Admin is created only while no admin
      // exists and ADMIN_BOOTSTRAP_EMAIL/PASSWORD are set (it must change the password and enrol 2FA).
      const admin = await seedAdmin(db, {
        email: process.env.ADMIN_BOOTSTRAP_EMAIL,
        password: process.env.ADMIN_BOOTSTRAP_PASSWORD,
      }).catch((error: unknown) => {
        this.log.error(`admin bootstrap failed: ${String(error)}`);
        return { createdBootstrap: false };
      });
      const counts = {
        admin: admin.createdBootstrap ? 1 : 0,
        // Fill only: never overwrite rows staff edited in the admin panel.
        biz: await seedBiz(db, false),
        blitz: await seedBlitz(db, false),
        wordTop: await seedWordTop(db),
        seasons: await seedSeasons(db),
        cards: await seedCards(db),
      };
      this.log.log(`content synced: ${JSON.stringify(counts)}`);
      return counts;
    } catch (error) {
      this.log.error(`content sync failed: ${String(error)}`);
      return null;
    } finally {
      await this.prisma.$queryRaw`SELECT pg_advisory_unlock(${LOCK_KEY})`;
    }
  }
}
