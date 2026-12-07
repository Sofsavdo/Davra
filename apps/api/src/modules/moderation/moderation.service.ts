import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  type Prisma,
  type ReportReason,
  type ReportTargetType,
} from '../../generated/prisma/client';
import { SettingsService } from '../settings/settings.service';
import { PrismaService } from '../../prisma/prisma.service';

type Tx = Prisma.TransactionClient;

/** 3 reports from 3 different people hide the content automatically (TZ 7.1). */
/** Restriction kinds. */
export const RESTRICT_LETTERS = 'letters';
/** How long a confirmed report keeps an author from writing letters, unless a moderator lifts it earlier. */
// TODO(TZ 4.2): Q40 — the TZ gives no duration; 30 days is the conservative default, configurable in M5.

export type ModerationDecision = 'keep' | 'hide' | 'restrict_author' | 'block_author';

/**
 * Reports, blocks, restrictions and the moderation journal (TZ 7.1). Moderator decisions are
 * available as service methods; the admin API and its roles arrive in M5 and call them.
 */
@Injectable()
export class ModerationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  // ------------------------------------------------------------------ journal

  async log(
    tx: Tx | PrismaService,
    entry: {
      actorAdminId?: string;
      targetType: string;
      targetId: string;
      action: string;
      reason?: string;
      before?: Prisma.InputJsonValue;
      after?: Prisma.InputJsonValue;
    },
  ): Promise<void> {
    await tx.moderationAction.create({
      data: {
        actorAdminId: entry.actorAdminId ?? null,
        targetType: entry.targetType,
        targetId: entry.targetId,
        action: entry.action,
        reason: entry.reason,
        before: entry.before,
        after: entry.after,
      },
    });
  }

  // ------------------------------------------------------------------ reports

  /**
   * Files a report. The same person can report the same content once; the third distinct report
   * hides it. Returns whether this report caused the auto-hide.
   */
  async report(
    reporterId: string,
    targetType: ReportTargetType,
    targetId: string,
    reason: ReportReason,
  ): Promise<{ hidden: boolean }> {
    return this.prisma.$transaction(async (tx) => {
      try {
        await tx.report.create({ data: { reporterId, targetType, targetId, reason } });
      } catch (error) {
        if ((error as { code?: string }).code === 'P2002') return { hidden: false }; // already reported: idempotent
        throw error;
      }
      const count = await tx.report.count({ where: { targetType, targetId } });
      if (count < (await this.settings.get('moderation.auto_hide_reports')))
        return { hidden: false };
      return {
        hidden: await this.hideTarget(tx, targetType, targetId, 'auto_hide', `${count} reports`),
      };
    });
  }

  /** Hides the content and journals it. A no-op when it is already hidden, removed or deleted. */
  async hideTarget(
    tx: Tx,
    targetType: ReportTargetType | 'letter' | 'quiz',
    targetId: string,
    action: string,
    reason: string,
    actorAdminId?: string,
  ): Promise<boolean> {
    if (targetType === 'letter') {
      const done = await tx.letter.updateMany({
        where: { id: targetId, status: { in: ['visible', 'held'] } },
        data: { status: 'hidden' },
      });
      if (done.count === 0) return false;
      await this.log(tx, {
        actorAdminId,
        targetType,
        targetId,
        action,
        reason,
        after: { status: 'hidden' },
      });
      return true;
    }
    const done = await tx.quiz.updateMany({
      where: { publicId: targetId, status: { in: ['draft', 'published'] } },
      data: { status: 'hidden' },
    });
    if (done.count === 0) return false;
    await this.log(tx, {
      actorAdminId,
      targetType,
      targetId,
      action,
      reason,
      after: { status: 'hidden' },
    });
    return true;
  }

  // ------------------------------------------------------------------ blocks

  async block(blockerId: string, blockedPublicId: string): Promise<void> {
    const blocked = await this.prisma.user.findUnique({
      where: { publicId: blockedPublicId },
      select: { id: true },
    });
    if (!blocked)
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'User not found' });
    await this.blockById(blockerId, blocked.id);
  }

  /** Used where the blocked person's identity must stay hidden (the author of an anonymous letter). */
  async blockById(blockerId: string, blockedId: string): Promise<void> {
    if (blockedId === blockerId) {
      throw new BadRequestException({
        code: 'CANNOT_BLOCK_SELF',
        message: 'You cannot block yourself',
      });
    }
    await this.prisma.userBlock.upsert({
      where: { blockerId_blockedId: { blockerId, blockedId } },
      create: { blockerId, blockedId },
      update: {},
    });
  }

  async unblock(blockerId: string, blockedPublicId: string): Promise<void> {
    await this.prisma.userBlock.deleteMany({
      where: { blockerId, blocked: { publicId: blockedPublicId } },
    });
  }

  async listBlocked(blockerId: string): Promise<{ publicId: string; displayName: string }[]> {
    const rows = await this.prisma.userBlock.findMany({
      where: { blockerId },
      orderBy: { createdAt: 'desc' },
      select: { blocked: { select: { publicId: true, displayName: true } } },
    });
    return rows.map((r) => r.blocked);
  }

  /** True when `a` blocked `b` or `b` blocked `a`: neither may write to the other. */
  async isBlockedEitherWay(a: string, b: string): Promise<boolean> {
    const count = await this.prisma.userBlock.count({
      where: {
        OR: [
          { blockerId: a, blockedId: b },
          { blockerId: b, blockedId: a },
        ],
      },
    });
    return count > 0;
  }

  // ------------------------------------------------------------------ restrictions

  async isRestricted(userId: string, kind: string, now = new Date()): Promise<boolean> {
    const count = await this.prisma.userRestriction.count({
      where: {
        userId,
        kind,
        liftedAt: null,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
    });
    return count > 0;
  }

  // ------------------------------------------------------------------ moderator decisions

  /**
   * A moderator's decision on a letter (TZ 7.1): keep, hide, restrict the author from writing letters,
   * or block the author. Every decision is journaled with the previous and new state.
   */
  async decideLetter(
    letterId: string,
    decision: ModerationDecision,
    reason: string,
    actorAdminId?: string,
    now = new Date(),
  ): Promise<void> {
    const restrictionDays = await this.settings.get('moderation.letter_restriction_days');
    await this.prisma.$transaction(async (tx) => {
      const letter = await tx.letter.findUnique({ where: { id: letterId } });
      if (!letter)
        throw new NotFoundException({ code: 'LETTER_NOT_FOUND', message: 'Letter not found' });
      const before = { status: letter.status };

      if (decision === 'keep') {
        if (letter.status === 'held' || letter.status === 'hidden') {
          await tx.letter.update({ where: { id: letterId }, data: { status: 'visible' } });
        }
        await this.log(tx, {
          actorAdminId,
          targetType: 'letter',
          targetId: letterId,
          action: 'keep',
          reason,
          before,
          after: { status: 'visible' },
        });
        return;
      }

      await tx.letter.updateMany({
        where: { id: letterId, status: { in: ['visible', 'held'] } },
        data: { status: 'hidden' },
      });
      await this.log(tx, {
        actorAdminId,
        targetType: 'letter',
        targetId: letterId,
        action: decision,
        reason,
        before,
        after: { status: 'hidden' },
      });

      if (decision === 'restrict_author') {
        await tx.userRestriction.create({
          data: {
            userId: letter.authorId,
            kind: RESTRICT_LETTERS,
            reason,
            expiresAt: new Date(now.getTime() + restrictionDays * 86_400_000),
          },
        });
        await this.log(tx, {
          actorAdminId,
          targetType: 'user',
          targetId: letter.authorId,
          action: 'restrict_letters',
          reason,
        });
      } else if (decision === 'block_author') {
        const author = await tx.user.findUniqueOrThrow({
          where: { id: letter.authorId },
          select: { status: true },
        });
        if (author.status !== 'blocked') {
          await tx.user.update({ where: { id: letter.authorId }, data: { status: 'blocked' } });
          await tx.userStatusHistory.create({
            data: {
              userId: letter.authorId,
              fromStatus: author.status,
              toStatus: 'blocked',
              reason,
              actorAdminId,
            },
          });
        }
        await this.log(tx, {
          actorAdminId,
          targetType: 'user',
          targetId: letter.authorId,
          action: 'block',
          reason,
        });
      }
    });
  }

  /** The moderation queue (TZ 7.1): held letters first, then reported ones, with report counts. */
  async queue(limit = 50): Promise<
    {
      id: string;
      body: string;
      authorId: string;
      status: string;
      risk: string;
      reports: number;
      createdAt: Date;
    }[]
  > {
    const reported = await this.prisma.report.groupBy({
      by: ['targetId'],
      where: { targetType: 'letter' },
      _count: { _all: true },
      orderBy: { _count: { targetId: 'desc' } },
      take: 500,
    });
    const counts = new Map(reported.map((r) => [r.targetId, r._count._all]));
    const letters = await this.prisma.letter.findMany({
      where: { OR: [{ status: 'held' }, { id: { in: [...counts.keys()] } }] },
      select: { id: true, body: true, authorId: true, status: true, risk: true, createdAt: true },
    });
    return letters
      .map((l) => ({ ...l, reports: counts.get(l.id) ?? 0 }))
      .sort(
        (a, b) =>
          Number(b.status === 'held') - Number(a.status === 'held') || b.reports - a.reports,
      )
      .slice(0, limit);
  }
}
