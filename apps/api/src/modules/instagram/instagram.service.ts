import { Injectable, type OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { UserMergeService } from '../users/user-merge.service';

const INSTAGRAM_RE = /^https:\/\/(www\.)?instagram\.com\/[A-Za-z0-9._/-]+\/?$/;

/** The offer link, or null when it is off or not a plain instagram.com address. */
export function offerUrl(value: string): string | null {
  const url = value.trim();
  return INSTAGRAM_RE.test(url) ? url : null;
}

/**
 * Optional one-time Instagram follow offer (TZ 5.1). A follow cannot be checked, so nothing is
 * rewarded: the click only reveals "Continue". It is offered once per person.
 */
@Injectable()
export class InstagramService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly merges: UserMergeService,
  ) {}

  onModuleInit(): void {
    this.merges.register({
      name: 'instagram_offer',
      merge: async (tx, from, to) => {
        const mine = await tx.instagramOffer.findUnique({ where: { userId: from } });
        if (!mine) return { moved: 0 };
        const exists = await tx.instagramOffer.findUnique({ where: { userId: to } });
        if (exists) await tx.instagramOffer.delete({ where: { userId: from } });
        else await tx.instagramOffer.update({ where: { userId: from }, data: { userId: to } });
        return { moved: exists ? 0 : 1 };
      },
    });
  }

  /**
   * The Instagram page to offer: a running sponsor campaign that carries its own `instagramUrl`
   * (a stable pick per person, so a reload shows the same page), else the platform account.
   */
  private async pick(userId: string): Promise<{ url: string | null; campaignId: string | null }> {
    const now = new Date();
    const running = await this.prisma.campaign.findMany({
      where: { status: 'active', startsAt: { lte: now }, endsAt: { gt: now } },
      select: { id: true, creative: true },
      orderBy: { id: 'asc' },
    });
    const sponsored = running
      .map((c) => ({
        id: c.id,
        url: offerUrl(String((c.creative as { instagramUrl?: string } | null)?.instagramUrl ?? '')),
      }))
      .filter((c): c is { id: string; url: string } => c.url !== null);
    if (sponsored.length > 0) {
      const index = parseInt(userId.replace(/-/g, '').slice(0, 8), 16) % sponsored.length;
      return { url: sponsored[index]!.url, campaignId: sponsored[index]!.id };
    }
    return { url: offerUrl(await this.settings.get('instagram.follow_url')), campaignId: null };
  }

  async status(userId: string): Promise<{ url: string | null; done: boolean; sponsored: boolean }> {
    const [offer, seen] = await Promise.all([
      this.pick(userId),
      this.prisma.instagramOffer.findUnique({ where: { userId } }),
    ]);
    if (!offer.url) return { url: null, done: true, sponsored: false };
    return { url: offer.url, done: Boolean(seen), sponsored: offer.campaignId !== null };
  }

  async click(userId: string): Promise<{ url: string | null; done: boolean; sponsored: boolean }> {
    const offer = await this.pick(userId);
    await this.prisma.instagramOffer.upsert({
      where: { userId },
      create: { userId, campaignId: offer.campaignId },
      update: {},
    });
    return this.status(userId);
  }
}
