import { Injectable, Logger, NotFoundException, type OnModuleInit } from '@nestjs/common';
import { newPublicId } from '../../common/crypto';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SettingsService } from '../settings/settings.service';
import { UserMergeService } from '../users/user-merge.service';
import { parseThresholds } from './milestone-rules';

export interface MilestoneView {
  publicId: string;
  milestone: number;
  playerNumber: number;
  displayName: string;
  lang: string;
  awardedAt: string;
}

/**
 * Platform milestones (TZ 2.2): the player who is number 1 000 000 (and 3 000 000) gets a Story
 * card. The winner is the Nth active account by sign-up time, found once by the worker; the
 * award is unique per milestone, so a repeated run never makes a second winner.
 */
@Injectable()
export class MilestonesService implements OnModuleInit {
  private readonly logger = new Logger(MilestonesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
    private readonly merges: UserMergeService,
  ) {}

  onModuleInit(): void {
    this.merges.register({
      name: 'milestones',
      merge: async (tx, from, to) => {
        const moved = await tx.milestoneAward.updateMany({
          where: { userId: from },
          data: { userId: to },
        });
        return { awards: moved.count };
      },
    });
  }

  /** Worker tick: award every reached threshold that has no winner yet. */
  async check(): Promise<{ awarded: number }> {
    const thresholds = parseThresholds(await this.settings.get('milestones.thresholds'));
    if (thresholds.length === 0) return { awarded: 0 };
    const players = await this.prisma.user.count({ where: { status: 'active' } });
    const done = new Set(
      (await this.prisma.milestoneAward.findMany({ select: { milestone: true } })).map(
        (a) => a.milestone,
      ),
    );
    let awarded = 0;
    for (const milestone of thresholds) {
      if (milestone > players || done.has(milestone)) continue;
      const [winner] = await this.prisma.user.findMany({
        where: { status: 'active' },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        skip: milestone - 1,
        take: 1,
        select: { id: true },
      });
      if (!winner) continue;
      const created = await this.prisma.milestoneAward.createMany({
        data: [
          {
            publicId: newPublicId(),
            milestone,
            userId: winner.id,
            playerNumber: milestone,
          } satisfies Prisma.MilestoneAwardCreateManyInput,
        ],
        skipDuplicates: true,
      });
      if (created.count === 0) continue;
      awarded++;
      this.logger.log(`milestone ${milestone} reached`);
      const award = await this.prisma.milestoneAward.findUniqueOrThrow({ where: { milestone } });
      await this.notifications.notify(winner.id, 'milestone_reached', {
        publicId: award.publicId,
        playerNumber: milestone,
      });
    }
    return { awarded };
  }

  async mine(userId: string): Promise<MilestoneView[]> {
    const rows = await this.prisma.milestoneAward.findMany({
      where: { userId },
      orderBy: { milestone: 'asc' },
      include: { user: { select: { displayName: true, lang: true } } },
    });
    return rows.map(toView);
  }

  /** Public: the card page and its image are opened from a shared link. */
  async get(publicId: string): Promise<MilestoneView> {
    const row = await this.prisma.milestoneAward.findUnique({
      where: { publicId },
      include: { user: { select: { displayName: true, lang: true } } },
    });
    if (!row) throw new NotFoundException({ code: 'MILESTONE_NOT_FOUND', message: 'Not found' });
    return toView(row);
  }
}

function toView(row: {
  publicId: string;
  milestone: number;
  playerNumber: number;
  awardedAt: Date;
  user: { displayName: string; lang: string };
}): MilestoneView {
  return {
    publicId: row.publicId,
    milestone: row.milestone,
    playerNumber: row.playerNumber,
    displayName: row.user.displayName,
    lang: row.user.lang,
    awardedAt: row.awardedAt.toISOString(),
  };
}
