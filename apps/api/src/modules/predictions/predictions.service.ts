import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { newPublicId } from '../../common/crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { XpService } from '../game-engine/xp.service';
import { SettingsService } from '../settings/settings.service';
import { UserMergeService } from '../users/user-merge.service';
import {
  cleanTexts,
  localized,
  MAX_OPTIONS,
  MAX_XP,
  MIN_OPTIONS,
  phaseOf,
  type Phase,
} from './prediction-rules';

const GRANT_BATCH = 200;
/** Resolved events stay on the page this long. */
const RECENT_DAYS = 14;
/** Closed events' counts barely move (only profile merges drop a pick); re-read now and then. */
const COUNTS_TTL_MS = 10 * 60_000;

export interface PredictionView {
  publicId: string;
  title: string;
  phase: Phase;
  closesAt: string;
  xpReward: number;
  options: { id: string; label: string; picks: number | null }[];
  myOptionId: string | null;
  correctOptionId: string | null;
}

export interface CreateInput {
  titles: unknown;
  options: unknown[];
  closesAt: Date;
  xpReward: number;
}

/** TAXMIN (TZ 4.7): admin events, one pick per person, XP for the right pick. No money, no stakes. */
@Injectable()
export class PredictionsService implements OnModuleInit {
  private readonly countCache = new Map<string, { at: number; byOption: Map<string, number> }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly xp: XpService,
    private readonly merges: UserMergeService,
  ) {}

  onModuleInit(): void {
    this.merges.register({
      name: 'predictions',
      merge: async (tx, from, to) => {
        // The surviving profile keeps its own pick for an event; the rest move over.
        const kept = await tx.predictionPick.findMany({
          where: { userId: to },
          select: { eventId: true },
        });
        const dropped = await tx.predictionPick.deleteMany({
          where: { userId: from, eventId: { in: kept.map((k) => k.eventId) } },
        });
        const moved = await tx.predictionPick.updateMany({
          where: { userId: from },
          data: { userId: to },
        });
        return { moved: moved.count, dropped: dropped.count };
      },
    });
  }

  async list(
    viewerId: string | undefined,
    lang: string,
    now = new Date(),
  ): Promise<PredictionView[]> {
    const since = new Date(now.getTime() - RECENT_DAYS * 86_400_000);
    const events = await this.prisma.predictionEvent.findMany({
      where: {
        OR: [{ status: 'open' }, { status: 'resolved', resolvedAt: { gte: since } }],
      },
      include: { options: { orderBy: { position: 'asc' } } },
      orderBy: { closesAt: 'asc' },
      take: 50,
    });
    const mine = viewerId
      ? await this.prisma.predictionPick.findMany({
          where: { userId: viewerId, eventId: { in: events.map((e) => e.id) } },
        })
      : [];
    const mineBy = new Map(mine.map((p) => [p.eventId, p.optionId]));
    const countBy = await this.closedCounts(
      events.filter((e) => phaseOf(e.status, e.closesAt, now) !== 'open').map((e) => e.id),
      now.getTime(),
    );
    return events.map((e) => {
      const phase = phaseOf(e.status, e.closesAt, now);
      return {
        publicId: e.publicId,
        title: localized(e.titles, lang),
        phase,
        closesAt: e.closesAt.toISOString(),
        xpReward: e.xpReward,
        // Counts stay hidden while picks are open so nobody just follows the crowd.
        options: e.options.map((o) => ({
          id: o.id,
          label: localized(o.labels, lang),
          picks: phase === 'open' ? null : (countBy.get(o.id) ?? 0),
        })),
        myOptionId: mineBy.get(e.id) ?? null,
        correctOptionId: phase === 'resolved' ? e.correctOptionId : null,
      };
    });
  }

  /**
   * Pick counts per option, only for events whose picks are closed (open ones show none). Those
   * counts no longer move, so they are cached: a popular event has hundreds of thousands of picks
   * and counting them on every page view would scan them all each time.
   */
  private async closedCounts(eventIds: string[], now: number): Promise<Map<string, number>> {
    const missing = eventIds.filter((id) => {
      const hit = this.countCache.get(id);
      return !hit || now - hit.at > COUNTS_TTL_MS;
    });
    if (missing.length > 0) {
      const rows = await this.prisma.predictionPick.groupBy({
        by: ['eventId', 'optionId'],
        where: { eventId: { in: missing } },
        _count: { _all: true },
      });
      for (const id of missing) this.countCache.set(id, { at: now, byOption: new Map() });
      for (const r of rows) this.countCache.get(r.eventId)!.byOption.set(r.optionId, r._count._all);
    }
    const out = new Map<string, number>();
    for (const id of eventIds)
      for (const [k, v] of this.countCache.get(id)!.byOption) out.set(k, v);
    return out;
  }

  async pick(userId: string, publicId: string, optionId: string, now = new Date()) {
    await this.settings.assertGameEnabled('taxmin');
    const event = await this.prisma.predictionEvent.findUnique({
      where: { publicId },
      include: { options: true },
    });
    if (!event) throw new NotFoundException({ code: 'PREDICTION_NOT_FOUND', message: 'Not found' });
    if (phaseOf(event.status, event.closesAt, now) !== 'open') {
      throw new ConflictException({ code: 'PREDICTION_CLOSED', message: 'Picks are closed' });
    }
    if (!event.options.some((o) => o.id === optionId)) {
      throw new BadRequestException({ code: 'PREDICTION_OPTION', message: 'Unknown option' });
    }
    try {
      await this.prisma.predictionPick.create({ data: { eventId: event.id, userId, optionId } });
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') {
        throw new ConflictException({ code: 'PREDICTION_PICKED', message: 'Already picked' });
      }
      throw e;
    }
    return { ok: true };
  }

  // ---- admin ----

  async create(input: CreateInput, now = new Date()) {
    const titles = cleanTexts(input.titles);
    if (!titles) {
      throw new BadRequestException({
        code: 'PREDICTION_TEXT',
        message: 'Uzbek title is required',
      });
    }
    const labels = input.options.map(cleanTexts);
    if (labels.length < MIN_OPTIONS || labels.length > MAX_OPTIONS || labels.some((l) => !l)) {
      throw new BadRequestException({
        code: 'PREDICTION_OPTIONS',
        message: `Give ${MIN_OPTIONS}-${MAX_OPTIONS} options with Uzbek text`,
      });
    }
    if (!(input.closesAt.getTime() > now.getTime())) {
      throw new BadRequestException({
        code: 'PREDICTION_DEADLINE',
        message: 'Deadline must be in the future',
      });
    }
    if (!Number.isInteger(input.xpReward) || input.xpReward < 1 || input.xpReward > MAX_XP) {
      throw new BadRequestException({ code: 'PREDICTION_XP', message: `XP must be 1-${MAX_XP}` });
    }
    const event = await this.prisma.predictionEvent.create({
      data: {
        publicId: newPublicId(),
        titles,
        closesAt: input.closesAt,
        xpReward: input.xpReward,
        options: { create: labels.map((l, position) => ({ position, labels: l! })) },
      },
    });
    return { publicId: event.publicId };
  }

  async adminList(now = new Date()) {
    const events = await this.prisma.predictionEvent.findMany({
      include: { options: { orderBy: { position: 'asc' } }, _count: { select: { picks: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const counts = await this.prisma.predictionPick.groupBy({
      by: ['optionId'],
      where: { eventId: { in: events.map((e) => e.id) } },
      _count: { _all: true },
    });
    const countBy = new Map(counts.map((c) => [c.optionId, c._count._all]));
    return events.map((e) => ({
      publicId: e.publicId,
      title: localized(e.titles, 'uz'),
      phase: phaseOf(e.status, e.closesAt, now),
      closesAt: e.closesAt.toISOString(),
      xpReward: e.xpReward,
      picks: e._count.picks,
      correctOptionId: e.correctOptionId,
      options: e.options.map((o) => ({
        id: o.id,
        label: localized(o.labels, 'uz'),
        picks: countBy.get(o.id) ?? 0,
      })),
    }));
  }

  /**
   * Names the winning option and pays XP once per right pick (idempotency key per event and person).
   * Repeating the call with the same option finishes any grants an earlier crash left undone.
   */
  async resolve(publicId: string, optionId: string, now = new Date()) {
    const event = await this.prisma.predictionEvent.findUnique({
      where: { publicId },
      include: { options: true },
    });
    if (!event) throw new NotFoundException({ code: 'PREDICTION_NOT_FOUND', message: 'Not found' });
    if (!event.options.some((o) => o.id === optionId)) {
      throw new BadRequestException({ code: 'PREDICTION_OPTION', message: 'Unknown option' });
    }
    if (
      event.status === 'cancelled' ||
      (event.status === 'resolved' && event.correctOptionId !== optionId)
    ) {
      throw new ConflictException({
        code: 'PREDICTION_FINAL',
        message: 'This event is already final',
      });
    }
    if (event.status === 'open') {
      await this.prisma.predictionEvent.updateMany({
        where: { id: event.id, status: 'open' },
        data: { status: 'resolved', correctOptionId: optionId, resolvedAt: now },
      });
      const fresh = await this.prisma.predictionEvent.findUniqueOrThrow({
        where: { id: event.id },
      });
      if (fresh.correctOptionId !== optionId) {
        throw new ConflictException({
          code: 'PREDICTION_FINAL',
          message: 'This event is already final',
        });
      }
    }
    let granted = 0;
    let cursor: string | undefined;
    for (;;) {
      const winners = await this.prisma.predictionPick.findMany({
        where: { eventId: event.id, optionId },
        orderBy: { id: 'asc' },
        take: GRANT_BATCH,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      if (winners.length === 0) break;
      await this.prisma.$transaction(async (tx) => {
        for (const w of winners) {
          const r = await this.xp.grant(tx, {
            userId: w.userId,
            amount: event.xpReward,
            reason: 'prediction',
            sourceType: 'prediction_event',
            sourceId: event.id,
            idempotencyKey: `taxmin:${event.id}:${w.userId}`,
          });
          if (r.granted) granted += 1;
        }
      });
      cursor = winners[winners.length - 1]!.id;
    }
    return { resolved: true, granted };
  }

  async cancel(publicId: string) {
    const r = await this.prisma.predictionEvent.updateMany({
      where: { publicId, status: 'open' },
      data: { status: 'cancelled' },
    });
    if (r.count === 0) {
      throw new ConflictException({
        code: 'PREDICTION_FINAL',
        message: 'This event is already final',
      });
    }
    return { cancelled: true };
  }
}
