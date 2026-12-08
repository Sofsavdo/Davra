import { Inject, Injectable } from '@nestjs/common';
import { type Redis } from 'ioredis';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { REDIS } from '../../redis/redis.module';
import { CampaignsService } from '../sponsors/campaigns.service';

/** At most two ads in one session (TZ 5: in-game ad slot). */
export const SESSION_AD_LIMIT = 2;
const SESSION_TTL_SEC = 1800;
const CLICK_DEDUPE_SEC = 60;

export interface ServedAd {
  campaignId: string;
  title: string;
  text: string;
  imageUrl?: string;
  hasLink: boolean;
}

interface AdCreative {
  title?: string;
  text?: string;
  imageUrl?: string;
  linkUrl?: string;
}

const today = (): Date => new Date(new Date().toISOString().slice(0, 10));

/**
 * In-game ad slots, priced per 1 000 impressions (TZ 5). An impression is counted when the server
 * hands the ad out; a click is counted on the redirect. Only aggregates are stored (TZ 5.5: a sponsor
 * never sees personal data).
 */
@Injectable()
export class AdsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly campaigns: CampaignsService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /** Picks the least-delivered running campaign; null when the session cap or the supply is used up. */
  async serve(sessionId: string, lang: string): Promise<ServedAd | null> {
    const key = `ads:sess:${sessionId}`;
    if (Number((await this.redis.get(key)) ?? 0) >= SESSION_AD_LIMIT) return null;

    const now = new Date();
    const running = await this.prisma.campaign.findMany({
      where: {
        format: 'ad_slot',
        status: 'active',
        startsAt: { lte: now },
        endsAt: { gt: now },
      },
      select: { id: true, quantity: true, audience: true, creative: true },
    });
    const eligible = running.filter((c) => {
      const langs = (c.audience as { langs?: string[] } | null)?.langs;
      return !langs?.length || langs.includes(lang);
    });
    if (eligible.length === 0) return null;

    const sums = await this.prisma.adStat.groupBy({
      by: ['campaignId'],
      where: { campaignId: { in: eligible.map((c) => c.id) } },
      _sum: { impressions: true },
    });
    const delivered = new Map(sums.map((s) => [s.campaignId, s._sum.impressions ?? 0]));
    const open = eligible
      .map((c) => ({ c, ratio: (delivered.get(c.id) ?? 0) / c.quantity }))
      .filter((x) => x.ratio < 1)
      .sort((a, b) => a.ratio - b.ratio || Math.random() - 0.5);
    const pick = open[0]?.c;
    if (!pick) return null;

    const creative = pick.creative as AdCreative;
    if (!creative.title || !creative.text) return null;

    const count = await this.redis.incr(key);
    if (count === 1) await this.redis.expire(key, SESSION_TTL_SEC);
    await this.bump(pick.id, 'impressions');
    await this.finishWhenFull(pick.id, pick.quantity);
    return {
      campaignId: pick.id,
      title: creative.title,
      text: creative.text,
      imageUrl: creative.imageUrl,
      hasLink: Boolean(creative.linkUrl),
    };
  }

  /** Counts one click per visitor per minute and returns the sponsor link. */
  async click(campaignId: string, visitor: string): Promise<string | null> {
    const campaign = await this.prisma.campaign.findFirst({
      where: { id: campaignId, format: 'ad_slot' },
      select: { creative: true },
    });
    const url = (campaign?.creative as AdCreative | undefined)?.linkUrl;
    if (!url || !/^https:\/\//i.test(url)) return null;
    const fresh = await this.redis.set(
      `ads:click:${campaignId}:${visitor}`,
      '1',
      'EX',
      CLICK_DEDUPE_SEC,
      'NX',
    );
    if (fresh === 'OK') await this.bump(campaignId, 'clicks');
    return url;
  }

  /** Aggregates for the sponsor and the admin: impressions, clicks, CTR and a daily series. */
  async report(campaignId: string) {
    const days = await this.prisma.adStat.findMany({
      where: { campaignId },
      orderBy: { day: 'asc' },
    });
    const impressions = days.reduce((n, d) => n + d.impressions, 0);
    const clicks = days.reduce((n, d) => n + d.clicks, 0);
    return {
      impressions,
      clicks,
      ctr: impressions > 0 ? Math.round((clicks / impressions) * 10_000) / 100 : 0,
      days: days.map((d) => ({
        day: d.day.toISOString().slice(0, 10),
        impressions: d.impressions,
        clicks: d.clicks,
      })),
    };
  }

  private async bump(campaignId: string, column: 'impressions' | 'clicks'): Promise<void> {
    const col = Prisma.raw(`"${column}"`);
    await this.prisma.$executeRaw(
      Prisma.sql`INSERT INTO ad_stats (campaign_id, day, ${col}) VALUES (${campaignId}::uuid, ${today()}, 1)
        ON CONFLICT (campaign_id, day) DO UPDATE SET ${col} = ad_stats.${col} + 1`,
    );
  }

  /** The ordered number of impressions is delivered: the campaign finishes by itself. */
  private async finishWhenFull(campaignId: string, quantity: number): Promise<void> {
    const total = await this.prisma.adStat.aggregate({
      where: { campaignId },
      _sum: { impressions: true },
    });
    if ((total._sum.impressions ?? 0) >= quantity) {
      await this.campaigns
        .transition(campaignId, 'finish', { type: 'system' }, { note: 'impression limit reached' })
        .catch(() => undefined);
    }
  }
}
