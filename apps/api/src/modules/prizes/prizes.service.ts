import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type EnvVars } from '../../config/env';
import { type VoucherStatus } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { pepperedHash } from '../../common/crypto';
import { parseCsv } from '../admin/csv';
import { seal } from '../../common/secret-box';
import { localDayStart } from '../notifications/notification-policy';

export const MAX_CODE_LENGTH = 128;
export const MAX_IMPORT_ROWS = 50_000;

export interface ImportResult {
  batchId: string;
  imported: number;
  duplicates: number;
  invalid: number;
}

const dayKey = (): Date =>
  new Date(new Date(localDayStart(new Date()).getTime() + 5 * 3600_000).toISOString().slice(0, 10));

/** Prize catalogue, voucher import and stock (TZ 6.2–6.4). */
@Injectable()
export class PrizesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<EnvVars, true>,
  ) {}

  private get pepper(): string {
    return this.config.get('TOKEN_PEPPER', { infer: true });
  }

  /**
   * Imports codes from CSV (first column, optional `code` header). Duplicates — inside the file or
   * already in this prize — are rejected and counted, never stored twice (TZ 6.2). Codes are encrypted;
   * only a keyed hash is used to detect duplicates.
   */
  async importCsv(
    prizeId: string,
    filename: string,
    csv: string,
    actorId: string | null,
  ): Promise<ImportResult> {
    const prize = await this.prisma.prize.findUnique({ where: { id: prizeId } });
    if (!prize)
      throw new NotFoundException({ code: 'PRIZE_NOT_FOUND', message: 'Prize not found' });

    const rows = parseCsv(csv);
    if (rows[0]?.[0]?.trim().toLowerCase() === 'code') rows.shift();
    if (rows.length > MAX_IMPORT_ROWS) {
      throw new BadRequestException({
        code: 'IMPORT_TOO_LARGE',
        message: `At most ${MAX_IMPORT_ROWS} rows per import`,
      });
    }

    let invalid = 0;
    let duplicates = 0;
    const seen = new Map<string, string>(); // hash → code
    for (const row of rows) {
      const code = (row[0] ?? '').trim();
      if (!code || code.length > MAX_CODE_LENGTH || /\s/.test(code)) {
        invalid += 1;
        continue;
      }
      const hash = pepperedHash(this.pepper, `${prizeId}:${code}`);
      if (seen.has(hash)) duplicates += 1;
      else seen.set(hash, code);
    }
    if (seen.size === 0 && rows.length === 0) {
      throw new BadRequestException({ code: 'IMPORT_EMPTY', message: 'No codes in the file' });
    }

    const hashes = [...seen.keys()];
    const known = new Set<string>();
    for (let i = 0; i < hashes.length; i += 5000) {
      const found = await this.prisma.voucher.findMany({
        where: { prizeId, codeHash: { in: hashes.slice(i, i + 5000) } },
        select: { codeHash: true },
      });
      for (const f of found) known.add(f.codeHash);
    }
    duplicates += known.size;
    const fresh = hashes.filter((h) => !known.has(h));

    return this.prisma.$transaction(
      async (tx) => {
        const batch = await tx.voucherBatch.create({
          data: {
            prizeId,
            filename: filename.slice(0, 200),
            imported: fresh.length,
            duplicates,
            invalid,
            createdBy: actorId,
          },
        });
        for (let i = 0; i < fresh.length; i += 1000) {
          const chunk = fresh.slice(i, i + 1000);
          const created = await tx.voucher.createManyAndReturn({
            data: chunk.map((hash) => ({
              prizeId,
              batchId: batch.id,
              codeHash: hash,
              codeEnc: seal(seen.get(hash)!, this.pepper, 'voucher-code'),
            })),
            select: { id: true },
          });
          await tx.voucherEvent.createMany({
            data: created.map((v) => ({
              voucherId: v.id,
              toStatus: 'available' as const,
              actorType: 'admin',
              actorId,
              reason: 'import',
            })),
          });
        }
        await tx.prizeInventory.upsert({
          where: { prizeId },
          create: { prizeId, total: fresh.length, remaining: fresh.length },
          update: { total: { increment: fresh.length }, remaining: { increment: fresh.length } },
        });
        return { batchId: batch.id, imported: fresh.length, duplicates, invalid };
      },
      { timeout: 120_000 },
    );
  }

  /** Stock view (TZ 6.4): totals plus a count per voucher status. */
  async inventory(prizeId: string) {
    const [inv, groups] = await Promise.all([
      this.prisma.prizeInventory.findUnique({ where: { prizeId } }),
      this.prisma.voucher.groupBy({
        by: ['status'],
        where: { prizeId },
        _count: { _all: true },
      }),
    ]);
    const by = Object.fromEntries(groups.map((g) => [g.status, g._count._all]));
    return {
      total: inv?.total ?? 0,
      remaining: inv?.remaining ?? 0,
      assigned: by.assigned ?? 0,
      delivered: by.delivered ?? 0,
      redeemed: by.redeemed ?? 0,
      expired: by.expired ?? 0,
      revoked: by.revoked ?? 0,
      failed: by.failed ?? 0,
    };
  }

  /** Sets or confirms today's limit (manual mode: the admin's number; auto: an override). */
  async setTodayLimit(prizeId: string, dailyLimit: number, actorId: string): Promise<void> {
    const prize = await this.prisma.prize.findUnique({ where: { id: prizeId } });
    if (!prize)
      throw new NotFoundException({ code: 'PRIZE_NOT_FOUND', message: 'Prize not found' });
    const day = dayKey();
    await this.prisma.prizeDailyLimit.upsert({
      where: { prizeId_day: { prizeId, day } },
      create: { prizeId, day, dailyLimit, mode: prize.limitMode, confirmedBy: actorId },
      update: { dailyLimit, mode: prize.limitMode, confirmedBy: actorId },
    });
  }

  /** Revokes a voucher; an unused one also leaves the stock (TZ 6.3 side states). */
  async revoke(voucherId: string, actorId: string, reason: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM vouchers WHERE id = ${voucherId}::uuid FOR UPDATE`;
      if (locked.length === 0) {
        throw new NotFoundException({ code: 'VOUCHER_NOT_FOUND', message: 'Voucher not found' });
      }
      const v = await tx.voucher.findUniqueOrThrow({ where: { id: voucherId } });
      if (['redeemed', 'revoked', 'expired'].includes(v.status)) {
        throw new ConflictException({ code: 'VOUCHER_FINAL', message: 'Voucher is already final' });
      }
      if (v.status === 'available') {
        await tx.$executeRaw`
          UPDATE prize_inventory SET remaining = remaining - 1, total = total - 1, updated_at = now()
          WHERE prize_id = ${v.prizeId}::uuid AND remaining > 0`;
      }
      await tx.voucher.update({ where: { id: voucherId }, data: { status: 'revoked' } });
      await tx.voucherEvent.create({
        data: {
          voucherId,
          fromStatus: v.status,
          toStatus: 'revoked',
          actorType: 'admin',
          actorId,
          reason: reason.slice(0, 120),
        },
      });
    });
  }

  /** Vouchers of a prize for the admin: who holds them and where they are, never the codes. */
  async listVouchers(prizeId: string, status?: string, take = 100) {
    const rows = await this.prisma.voucher.findMany({
      where: { prizeId, ...(status ? { status: status as VoucherStatus } : {}) },
      include: { user: { select: { publicId: true, displayName: true } } },
      orderBy: { updatedAt: 'desc' },
      take: Math.min(take, 200),
    });
    return rows.map((v) => ({
      id: v.id,
      status: v.status,
      user: v.user ? { publicId: v.user.publicId, displayName: v.user.displayName } : null,
      assignedAt: v.assignedAt,
      claimBy: v.claimBy,
      expiresAt: v.expiresAt,
    }));
  }

  /** What a sponsor may see: counts per prize, no codes and no people (TZ 5.5, 8.3). */
  async sponsorStats(sponsorId: string) {
    const prizes = await this.prisma.prize.findMany({
      where: { sponsorId },
      select: { id: true, name: true, active: true, validityDays: true },
      orderBy: { createdAt: 'desc' },
    });
    return Promise.all(
      prizes.map(async (p) => {
        const inv = await this.inventory(p.id);
        return {
          id: p.id,
          name: p.name,
          active: p.active,
          validityDays: p.validityDays,
          ...inv,
          // The sponsor is told when the stock is gone (TZ 6.4).
          outOfStock: inv.total > 0 && inv.remaining === 0,
        };
      }),
    );
  }
}
