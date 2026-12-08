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

  async status(userId: string): Promise<{ url: string | null; done: boolean }> {
    const url = offerUrl(await this.settings.get('instagram.follow_url'));
    if (!url) return { url: null, done: true };
    const seen = await this.prisma.instagramOffer.findUnique({ where: { userId } });
    return { url, done: Boolean(seen) };
  }

  async click(userId: string): Promise<{ url: string | null; done: boolean }> {
    await this.prisma.instagramOffer.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });
    return this.status(userId);
  }
}
