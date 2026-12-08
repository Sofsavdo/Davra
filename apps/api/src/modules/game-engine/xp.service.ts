import { Injectable, type OnModuleInit } from '@nestjs/common';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { UserMergeService } from '../users/user-merge.service';
import { SettingsService } from '../settings/settings.service';
import { levelFor, xpForLevel } from './level';

export interface XpGrant {
  userId: string;
  amount: number;
  reason: string;
  sourceType: string;
  sourceId: string;
  /** A repeat of the same key changes nothing. */
  idempotencyKey: string;
}

/** The XP journal and the materialized total/level (TZ 2.3, 9.4). Only this service writes them. */
@Injectable()
export class XpService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly merges: UserMergeService,
  ) {}

  onModuleInit(): void {
    this.merges.register({ name: 'xp', merge: (tx, from, to) => this.mergeUsers(tx, from, to) });
  }

  /**
   * Guest -> Telegram merge (TZ 3.1): the profile with more XP wins, nothing is added up. The journal is
   * never edited: the source is zeroed with a negative row and the target gets the difference as a
   * positive row. Play history moves to the surviving profile.
   */
  private async mergeUsers(
    tx: Prisma.TransactionClient,
    from: string,
    to: string,
  ): Promise<Record<string, number>> {
    const [a, b] = await Promise.all([
      tx.userLevel.findUnique({ where: { userId: from } }),
      tx.userLevel.findUnique({ where: { userId: to } }),
    ]);
    const fromXp = a?.xpTotal ?? 0;
    const lift = Math.max(0, fromXp - (b?.xpTotal ?? 0));
    if (fromXp > 0) {
      await this.grant(tx, {
        userId: from,
        amount: -fromXp,
        reason: 'user_merge',
        sourceType: 'user_merge',
        sourceId: to,
        idempotencyKey: `merge:${from}:${to}:out`,
      });
    }
    if (lift > 0) {
      await this.grant(tx, {
        userId: to,
        amount: lift,
        reason: 'user_merge',
        sourceType: 'user_merge',
        sourceId: from,
        idempotencyKey: `merge:${from}:${to}:in`,
      });
    }
    const moved = await tx.gameSession.updateMany({
      where: { userId: from },
      data: { userId: to },
    });
    return { xpMoved: lift, sessionsMoved: moved.count };
  }

  /** Appends the journal row and moves the total; run inside the caller's transaction. */
  async grant(
    tx: Prisma.TransactionClient,
    g: XpGrant,
  ): Promise<{ granted: boolean; xpTotal: number; level: number }> {
    const inserted = await tx.$executeRaw`
      INSERT INTO xp_transactions (id, user_id, amount, reason, source_type, source_id, idempotency_key, created_at)
      VALUES (gen_random_uuid(), ${g.userId}::uuid, ${g.amount}, ${g.reason}, ${g.sourceType}, ${g.sourceId}, ${g.idempotencyKey}, now())
      ON CONFLICT (idempotency_key) DO NOTHING`;
    if (inserted === 0) {
      const current = await tx.userLevel.findUnique({ where: { userId: g.userId } });
      return { granted: false, xpTotal: current?.xpTotal ?? 0, level: current?.level ?? 1 };
    }
    const rows = await tx.$queryRaw<{ xp_total: number }[]>`
      INSERT INTO user_levels (user_id, xp_total, level, updated_at)
      VALUES (${g.userId}::uuid, GREATEST(${g.amount}, 0), 1, now())
      ON CONFLICT (user_id) DO UPDATE
        SET xp_total = GREATEST(user_levels.xp_total + ${g.amount}, 0), updated_at = now()
      RETURNING xp_total`;
    const xpTotal = rows[0]!.xp_total;
    const level = levelFor(xpTotal, await this.settings.get('xp.level_base'));
    await tx.userLevel.update({ where: { userId: g.userId }, data: { level } });
    return { granted: true, xpTotal, level };
  }

  async summary(userId: string) {
    const [row, base] = await Promise.all([
      this.prisma.userLevel.findUnique({ where: { userId } }),
      this.settings.get('xp.level_base'),
    ]);
    const xpTotal = row?.xpTotal ?? 0;
    const level = row?.level ?? 1;
    return {
      xpTotal,
      level,
      levelStartXp: xpForLevel(level, base),
      nextLevelXp: xpForLevel(level + 1, base),
    };
  }
}
