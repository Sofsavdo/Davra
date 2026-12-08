import { UploadsService } from '../uploads/uploads.service';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { type Campaign, type CampaignFormat, type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { WordFilterService } from '../moderation/word-filter.service';
import { type AdminPrincipal } from '../admin/admin.types';
import { SPONSOR_EDITABLE } from './campaign-state';
import { CampaignsService } from './campaigns.service';
import { type CampaignDto, type CampaignPatchDto, type CreativeDto } from './dto';
import { ORDERABLE_FORMATS, quote } from './pricing';

/** Everything a sponsor cabinet user can do; every query carries `sponsorId` from the session (TZ 5.3). */
@Injectable()
export class CabinetService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly words: WordFilterService,
    private readonly campaigns: CampaignsService,
    private readonly uploads: UploadsService,
  ) {}

  /** The sponsor of a cabinet user; staff without a sponsor never pass. */
  sponsorIdOf(admin: AdminPrincipal): string {
    if (!admin.sponsorId) {
      throw new ForbiddenException({
        code: 'SPONSOR_SCOPE_REQUIRED',
        message: 'Sponsor accounts only',
      });
    }
    return admin.sponsorId;
  }

  async activeSponsor(admin: AdminPrincipal) {
    const sponsor = await this.prisma.sponsor.findUnique({
      where: { id: this.sponsorIdOf(admin) },
    });
    if (!sponsor || sponsor.status !== 'approved') {
      throw new ForbiddenException({
        code: 'SPONSOR_NOT_APPROVED',
        message: 'Sponsor is not active',
      });
    }
    return sponsor;
  }

  async quoteFor(format: CampaignFormat, quantity: number, startsAt: Date, endsAt: Date) {
    if (!ORDERABLE_FORMATS.includes(format)) {
      throw new BadRequestException({ code: 'FORMAT_NOT_ORDERABLE', message: 'Not orderable' });
    }
    const price = await this.prisma.priceItem.findUnique({ where: { format } });
    if (!price?.active) {
      throw new BadRequestException({ code: 'PRICE_NOT_SET', message: 'No price for this format' });
    }
    const result = quote(price, quantity, startsAt, endsAt);
    if (!result.ok) {
      throw new BadRequestException({
        code: result.reason === 'bad_period' ? 'PERIOD_INVALID' : 'QUANTITY_TOO_LOW',
        message: result.reason,
        details: { minQuantity: price.minQuantity },
      });
    }
    return { ...result, unit: price.unit };
  }

  /** Creative text is user-written text: it passes the moderation filter like everything else. */
  private async checkCreative(creative: CreativeDto, sponsorId: string): Promise<void> {
    if (creative.imageUrl) await this.uploads.assertImageOwned(creative.imageUrl, sponsorId);
    for (const text of [creative.title, creative.text]) {
      const checked = await this.words.check(text, {
        maxLength: 400,
        allowLinks: true,
        allowPhones: true,
      });
      if (!checked.ok) {
        throw new BadRequestException({
          code: 'CREATIVE_REJECTED',
          message: 'Creative text is not allowed',
          details: { reasons: checked.reasons },
        });
      }
    }
  }

  private parsePeriod(startsAt: string, endsAt: string): [Date, Date] {
    const from = new Date(startsAt);
    const to = new Date(endsAt);
    if (!(to > from)) {
      throw new BadRequestException({ code: 'PERIOD_INVALID', message: 'End must follow start' });
    }
    return [from, to];
  }

  async create(admin: AdminPrincipal, dto: CampaignDto): Promise<Campaign> {
    const sponsor = await this.activeSponsor(admin);
    const [from, to] = this.parsePeriod(dto.startsAt, dto.endsAt);
    await this.checkCreative(dto.creative, sponsor.id);
    const priced = await this.quoteFor(dto.format, dto.quantity, from, to);
    return this.prisma.$transaction(async (tx) => {
      const campaign = await tx.campaign.create({
        data: {
          sponsorId: sponsor.id,
          format: dto.format,
          name: dto.name,
          quantity: priced.quantity,
          unit: priced.unit,
          priceUzs: priced.priceUzs,
          startsAt: from,
          endsAt: to,
          audience: dto.audience as unknown as Prisma.InputJsonValue,
          creative: dto.creative as unknown as Prisma.InputJsonValue,
          createdBy: admin.id,
        },
      });
      await tx.campaignEvent.create({
        data: {
          campaignId: campaign.id,
          actorType: 'sponsor',
          actorId: admin.id,
          action: 'create',
          toStatus: 'draft',
        },
      });
      return campaign;
    });
  }

  async get(admin: AdminPrincipal, id: string) {
    const campaign = await this.prisma.campaign.findFirst({
      where: { id, sponsorId: this.sponsorIdOf(admin) },
      include: { events: { orderBy: { createdAt: 'asc' } } },
    });
    if (!campaign)
      throw new NotFoundException({ code: 'CAMPAIGN_NOT_FOUND', message: 'Not found' });
    return campaign;
  }

  async patch(admin: AdminPrincipal, id: string, dto: CampaignPatchDto): Promise<Campaign> {
    await this.activeSponsor(admin);
    const current = await this.get(admin, id);
    if (!SPONSOR_EDITABLE.includes(current.status)) {
      throw new BadRequestException({
        code: 'CAMPAIGN_LOCKED',
        message: 'Campaign is under review',
      });
    }
    if (dto.creative) await this.checkCreative(dto.creative, current.sponsorId);
    const from = dto.startsAt ? new Date(dto.startsAt) : current.startsAt;
    const to = dto.endsAt ? new Date(dto.endsAt) : current.endsAt;
    if (!(to > from)) {
      throw new BadRequestException({ code: 'PERIOD_INVALID', message: 'End must follow start' });
    }
    const priced = await this.quoteFor(current.format, dto.quantity ?? current.quantity, from, to);
    return this.prisma.campaign.update({
      where: { id },
      data: {
        name: dto.name,
        quantity: priced.quantity,
        priceUzs: priced.priceUzs,
        startsAt: from,
        endsAt: to,
        audience: dto.audience as unknown as Prisma.InputJsonValue | undefined,
        creative: dto.creative as unknown as Prisma.InputJsonValue | undefined,
      },
    });
  }

  /** Re-prices from the current price list at submit time, then hands the order to the admin. */
  async submit(admin: AdminPrincipal, id: string): Promise<Campaign> {
    await this.activeSponsor(admin);
    const current = await this.get(admin, id);
    if (current.startsAt <= new Date()) {
      throw new BadRequestException({
        code: 'PERIOD_INVALID',
        message: 'Start must be in the future',
      });
    }
    const priced = await this.quoteFor(
      current.format,
      current.quantity,
      current.startsAt,
      current.endsAt,
    );
    return this.campaigns.transition(
      id,
      'submit',
      { type: 'sponsor', id: admin.id },
      {
        sponsorId: current.sponsorId,
        data: {
          priceUzs: priced.priceUzs,
          quantity: priced.quantity,
          submittedAt: new Date(),
          reviewNote: null,
        },
      },
    );
  }

  async summary(admin: AdminPrincipal) {
    const sponsorId = this.sponsorIdOf(admin);
    const byStatus = await this.prisma.campaign.groupBy({
      by: ['status'],
      where: { sponsorId },
      _count: { _all: true },
      _sum: { priceUzs: true },
    });
    return byStatus.map((row) => ({
      status: row.status,
      campaigns: row._count._all,
      priceUzs: row._sum.priceUzs ?? 0,
    }));
  }
}
