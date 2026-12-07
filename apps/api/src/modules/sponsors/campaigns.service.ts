import { ConflictException, Injectable } from '@nestjs/common';
import { type Campaign, type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { type CampaignAction, nextStatus } from './campaign-state';

export interface Actor {
  type: 'admin' | 'sponsor' | 'system';
  id?: string;
}

/** Status changes with an append-only history; the guarded update makes a double click harmless. */
@Injectable()
export class CampaignsService {
  constructor(private readonly prisma: PrismaService) {}

  async transition(
    campaignId: string,
    action: CampaignAction,
    actor: Actor,
    options: {
      note?: string;
      data?: Prisma.CampaignUpdateManyMutationInput;
      sponsorId?: string;
    } = {},
  ): Promise<Campaign> {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.campaign.findFirst({
        where: { id: campaignId, ...(options.sponsorId ? { sponsorId: options.sponsorId } : {}) },
      });
      if (!current)
        throw new ConflictException({ code: 'CAMPAIGN_NOT_FOUND', message: 'Not found' });
      const to = nextStatus(current.status, action);
      if (!to) {
        throw new ConflictException({
          code: 'CAMPAIGN_STATE',
          message: `Cannot ${action} a ${current.status} campaign`,
        });
      }
      const moved = await tx.campaign.updateMany({
        where: { id: campaignId, status: current.status },
        data: { ...options.data, status: to },
      });
      if (moved.count !== 1) {
        throw new ConflictException({ code: 'CAMPAIGN_STATE', message: 'Changed meanwhile' });
      }
      await tx.campaignEvent.create({
        data: {
          campaignId,
          actorType: actor.type,
          actorId: actor.id,
          action,
          fromStatus: current.status,
          toStatus: to,
          note: options.note,
        },
      });
      return tx.campaign.findUniqueOrThrow({ where: { id: campaignId } });
    });
  }

  /**
   * Auto start and finish (TZ 5.3): a paid, approved campaign starts at its start time; an active or
   * paused one ends at its end time. Returns how many campaigns changed.
   */
  async tick(now = new Date()): Promise<{ started: number; finished: number }> {
    const due = await this.prisma.campaign.findMany({
      where: {
        status: 'approved',
        paidAt: { not: null },
        startsAt: { lte: now },
        endsAt: { gt: now },
      },
      select: { id: true },
      take: 500,
    });
    let started = 0;
    for (const { id } of due) {
      try {
        await this.transition(id, 'start', { type: 'system' });
        started++;
      } catch {
        // changed by someone else in between: next tick will see the new state
      }
    }
    const over = await this.prisma.campaign.findMany({
      where: { status: { in: ['active', 'paused'] }, endsAt: { lte: now } },
      select: { id: true },
      take: 500,
    });
    let finished = 0;
    for (const { id } of over) {
      try {
        await this.transition(id, 'finish', { type: 'system' }, { note: 'period ended' });
        finished++;
      } catch {
        // see above
      }
    }
    return { started, finished };
  }
}
