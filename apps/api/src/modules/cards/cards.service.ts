import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { newPublicId } from '../../common/crypto';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { WordFilterService } from '../moderation/word-filter.service';
import { ReferralService } from '../prizes/referral.service';
import { SeasonsService } from '../seasons/seasons.service';
import { ShareEventsService } from '../share/share-events.service';
import {
  CARD_NAME_MAX,
  CARD_WISH_MAX,
  evaluate,
  parseStyle,
  parseUnlock,
  type CardStyle,
  type Facts,
  type Unlock,
} from './card-rules';

export interface TemplateView {
  code: string;
  kind: 'greeting' | 'result' | 'recap';
  names: Record<string, string>;
  style: CardStyle;
  /** `open` is usable now; `locked` shows what to do (never a price). */
  state: 'open' | 'locked';
  /** What opens it: shown as a hint, with progress where it is a count. */
  requirement: { type: Unlock['type']; need: number; have: number; url?: string } | null;
}

export interface PublicCard {
  publicId: string;
  /** Which template it was made from: the web picks the template's art by this code. */
  templateCode: string;
  kind: 'greeting' | 'result' | 'recap';
  lang: string;
  authorName: string;
  name: string | null;
  wish: string | null;
  game: string | null;
  score: number | null;
  /** Recap cards: the season's numbers. */
  stats: Record<string, unknown> | null;
  style: CardStyle;
}

export interface CreateCardInput {
  templateCode: string;
  name?: string;
  wish?: string;
  /** Result cards: the finished game play the score is read from. */
  sessionId?: string;
  /** Recap cards: the season the numbers are read for. */
  seasonCode?: string;
}

const RESULT_GAMES = ['blitz', 'word_top', 'memory', 'iq'];

/** The card constructor (TZ 4.3): greeting and result cards from free or earned templates. */
@Injectable()
export class CardsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly words: WordFilterService,
    private readonly referrals: ReferralService,
    private readonly shareEvents: ShareEventsService,
    private readonly seasons: SeasonsService,
  ) {}

  private unlockOf(row: { unlock: Prisma.JsonValue }): Unlock {
    // A broken rule must never open a template for free: treat it as impossible to meet.
    return parseUnlock(row.unlock) ?? { type: 'level', level: 100 };
  }

  private async facts(userId: string, unlocks: Unlock[]): Promise<Facts> {
    const need = (t: Unlock['type']) => unlocks.some((u) => u.type === t);
    const [level, rewards, subs, friends] = await Promise.all([
      need('level')
        ? this.prisma.userLevel.findUnique({ where: { userId } })
        : Promise.resolve(null),
      need('streak')
        ? this.prisma.streakReward.findMany({ where: { userId }, select: { milestone: true } })
        : Promise.resolve([]),
      need('sponsor')
        ? this.prisma.channelSubscription.findMany({
            where: { userId, state: { in: ['verified', 'join_requested'] } },
            select: { campaignId: true },
          })
        : Promise.resolve([]),
      need('friends') ? this.referrals.qualifiedCount(userId) : Promise.resolve(0),
    ]);
    return {
      level: level?.level ?? 1,
      friends,
      streakMilestones: rewards.map((r) => r.milestone),
      subscribedCampaigns: subs.map((s) => s.campaignId),
    };
  }

  async templates(userId: string, kind?: string): Promise<TemplateView[]> {
    // Seasonal templates show only while their season runs; the rest are always on (TZ 4.3).
    const season = await this.seasons.current();
    const rows = await this.prisma.cardTemplate.findMany({
      where: {
        active: true,
        ...(kind ? { kind } : {}),
        OR: [{ seasonCode: null }, ...(season ? [{ seasonCode: season.code }] : [])],
      },
      orderBy: [{ kind: 'asc' }, { sort: 'asc' }, { code: 'asc' }],
    });
    const unlocks = rows.map((r) => this.unlockOf(r));
    const [facts, opened] = await Promise.all([
      this.facts(userId, unlocks),
      this.prisma.cardUnlock.findMany({ where: { userId }, select: { templateCode: true } }),
    ]);
    const openedCodes = new Set(opened.map((o) => o.templateCode));
    const fresh: { code: string; via: string }[] = [];

    const views = rows.flatMap((row, i): TemplateView[] => {
      const style = parseStyle(row.style);
      if (!style) return [];
      const unlock = unlocks[i]!;
      const state = evaluate(unlock, facts);
      const open = state.unlocked || openedCodes.has(row.code);
      if (state.unlocked && unlock.type !== 'free' && !openedCodes.has(row.code)) {
        fresh.push({ code: row.code, via: unlock.type });
      }
      return [
        {
          code: row.code,
          kind: row.kind as 'greeting' | 'result' | 'recap',
          names: row.names as Record<string, string>,
          style,
          state: open ? 'open' : 'locked',
          requirement:
            open || unlock.type === 'free'
              ? null
              : {
                  type: unlock.type,
                  need: state.need,
                  have: state.have,
                  ...(unlock.type === 'sponsor_visit' ? { url: unlock.url } : {}),
                },
        },
      ];
    });
    if (fresh.length > 0) {
      await this.prisma.cardUnlock.createMany({
        data: fresh.map((f) => ({ userId, templateCode: f.code, via: f.via })),
        skipDuplicates: true,
      });
    }
    return views;
  }

  /** "Open the sponsor's page" unlock (TZ 4.3): recorded once, then the template stays open. */
  async visitSponsor(userId: string, code: string): Promise<{ url: string }> {
    const row = await this.prisma.cardTemplate.findFirst({ where: { code, active: true } });
    const unlock = row ? parseUnlock(row.unlock) : null;
    if (!row || unlock?.type !== 'sponsor_visit') {
      throw new NotFoundException({ code: 'CARD_TEMPLATE_NOT_FOUND', message: 'No such template' });
    }
    await this.prisma.cardUnlock.createMany({
      data: [{ userId, templateCode: code, via: 'sponsor_visit' }],
      skipDuplicates: true,
    });
    return { url: unlock.url };
  }

  async create(userId: string, input: CreateCardInput): Promise<PublicCard> {
    const row = await this.prisma.cardTemplate.findFirst({
      where: { code: input.templateCode, active: true },
    });
    const style = row ? parseStyle(row.style) : null;
    if (!row || !style) {
      throw new NotFoundException({ code: 'CARD_TEMPLATE_NOT_FOUND', message: 'No such template' });
    }
    const view = (await this.templates(userId, row.kind)).find((t) => t.code === row.code);
    if (view?.state !== 'open') {
      throw new ForbiddenException({
        code: 'CARD_LOCKED',
        message: 'This template is not open yet',
        details: { requirement: view?.requirement ?? null },
      });
    }
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { lang: true, displayName: true },
    });

    let name: string | null = null;
    let wish: string | null = null;
    let game: string | null = null;
    let score: number | null = null;
    let stats: Prisma.InputJsonObject | undefined;

    if (row.kind === 'recap') {
      if (!input.seasonCode) {
        throw new BadRequestException({ code: 'CARD_SEASON_REQUIRED', message: 'Pick a season' });
      }
      const recap = await this.seasons.recap(userId, input.seasonCode);
      stats = {
        season: recap.season.names[user.lang] ?? recap.season.code,
        friends: recap.friendsAnswered,
        bestFriend: recap.bestFriend,
        letters: recap.lettersReceived,
        plays: recap.plays,
        xp: recap.xp,
      };
    } else if (row.kind === 'greeting') {
      name = await this.clean(input.name, CARD_NAME_MAX, 'name');
      wish = await this.clean(input.wish, CARD_WISH_MAX, 'wish');
    } else {
      if (!input.sessionId) {
        throw new BadRequestException({ code: 'CARD_SESSION_REQUIRED', message: 'Pick a result' });
      }
      const session = await this.prisma.gameSession.findUnique({ where: { id: input.sessionId } });
      if (
        !session ||
        session.userId !== userId ||
        session.status !== 'completed' ||
        session.suspicious ||
        !RESULT_GAMES.includes(session.game)
      ) {
        throw new ConflictException({
          code: 'CARD_RESULT_INVALID',
          message: 'This result cannot be put on a card',
        });
      }
      // The score comes from the server's own record, never from the client.
      game = session.game;
      score = session.score ?? 0;
    }

    const card = await this.prisma.userCard.create({
      data: {
        publicId: newPublicId(),
        userId,
        templateCode: row.code,
        kind: row.kind,
        lang: user.lang,
        name,
        wish,
        game,
        score,
        ...(stats ? { stats } : {}),
      },
    });
    await this.shareEvents.record({
      objectType: 'card',
      objectId: card.publicId,
      event: 'create',
      userId,
    });
    return this.toPublic(card, style, user.displayName);
  }

  /** User text always passes the moderation filter (CLAUDE.md). */
  private async clean(value: string | undefined, max: number, field: string): Promise<string> {
    const text = (value ?? '').trim();
    if (text.length === 0) {
      throw new BadRequestException({ code: 'CARD_TEXT_REQUIRED', message: `Write the ${field}` });
    }
    const checked = await this.words.check(text, { maxLength: max });
    if (!checked.ok) {
      throw new BadRequestException({
        code: 'CARD_REJECTED',
        message: 'Write it differently',
        details: { reasons: checked.reasons },
      });
    }
    return checked.text;
  }

  async getPublic(publicId: string): Promise<PublicCard> {
    const card = await this.prisma.userCard.findUnique({
      where: { publicId },
      include: { user: { select: { displayName: true } } },
    });
    const template = card
      ? await this.prisma.cardTemplate.findUnique({ where: { code: card.templateCode } })
      : null;
    const style = template ? parseStyle(template.style) : null;
    if (!card || !style) {
      throw new NotFoundException({ code: 'CARD_NOT_FOUND', message: 'Card not found' });
    }
    return this.toPublic(card, style, card.user.displayName);
  }

  async mine(userId: string): Promise<{ publicId: string; kind: string; createdAt: string }[]> {
    const rows = await this.prisma.userCard.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    return rows.map((r) => ({
      publicId: r.publicId,
      kind: r.kind,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  private toPublic(
    card: {
      publicId: string;
      templateCode: string;
      kind: string;
      lang: string;
      name: string | null;
      wish: string | null;
      game: string | null;
      score: number | null;
      stats: Prisma.JsonValue | null;
    },
    style: CardStyle,
    authorName: string,
  ): PublicCard {
    return {
      publicId: card.publicId,
      templateCode: card.templateCode,
      kind: card.kind as 'greeting' | 'result' | 'recap',
      lang: card.lang,
      authorName,
      name: card.name,
      wish: card.wish,
      game: card.game,
      score: card.score,
      stats: (card.stats as Record<string, unknown> | null) ?? null,
      style,
    };
  }
}
