import { SettingsService } from '../settings/settings.service';
import { isMinor, type AgeGroup } from '@davra/shared';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { newPublicId } from '../../common/crypto';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ContentClassifier } from '../moderation/content-classifier';
import { toCompactSkeleton } from '../moderation/normalize';
import { ModerationService, RESTRICT_LETTERS } from '../moderation/moderation.service';
import { WordFilterService } from '../moderation/word-filter.service';
import { ShareEventsService } from '../share/share-events.service';
import { UserMergeService } from '../users/user-merge.service';
import {
  type InboxDto,
  type LetterBoxDto,
  LETTER_MAX_LENGTH,
  type PublicLetterBoxDto,
  type UpdateLetterBoxDto,
  type WriteLetterDto,
} from './letters.dto';
import {
  type BoxRule,
  FRIENDS_TO_UNLOCK,
  isOpen,
  opensAtFor,
  revealedWords,
} from './letter-unlock';

type Tx = Prisma.TransactionClient;
type Db = Tx | PrismaService;

const INBOX_LIMIT = 200;
/** Letters one person may send to one box per day (spam control). */
// TODO(TZ 4.2): Q40 — the TZ sets no per-box limit; 3 a day keeps a letter box from being flooded.

function notFound(code: string, message: string): NotFoundException {
  return new NotFoundException({ code, message });
}

/** Valid calendar day in a leap year, so 29 February is allowed. */
function isValidDay(month: number, day: number): boolean {
  const d = new Date(Date.UTC(2024, month - 1, day));
  return d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

function toRule(box: {
  unlockRule: BoxRule['unlockRule'];
  unlockAt: Date | null;
  birthdayMonth: number | null;
  birthdayDay: number | null;
}): BoxRule {
  return {
    unlockRule: box.unlockRule,
    unlockAt: box.unlockAt,
    birthdayMonth: box.birthdayMonth,
    birthdayDay: box.birthdayDay,
  };
}

/** Secret letters (TZ 4.2). The recipient never receives an anonymous author or a locked text. */
@Injectable()
export class LettersService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly moderation: ModerationService,
    private readonly words: WordFilterService,
    private readonly classifier: ContentClassifier,
    private readonly shareEvents: ShareEventsService,
    private readonly merges: UserMergeService,
    private readonly settings: SettingsService,
  ) {}

  onModuleInit(): void {
    this.merges.register({
      name: 'letters',
      merge: (tx, from, to) => this.mergeUsers(tx, from, to),
    });
  }

  // ------------------------------------------------------------------ the box

  /** The user's own box, created on first use with the weekly rule (Sunday 21:00). */
  private async ensureBox(db: Db, ownerId: string) {
    const existing = await db.letterBox.findUnique({ where: { ownerId } });
    if (existing) return existing;
    // ON CONFLICT DO NOTHING: parallel first requests must not abort a surrounding transaction.
    await db.letterBox.createMany({
      data: [{ ownerId, publicId: newPublicId() }],
      skipDuplicates: true,
    });
    return db.letterBox.findUniqueOrThrow({ where: { ownerId } });
  }

  async getMyBox(userId: string): Promise<LetterBoxDto> {
    const box = await this.ensureBox(this.prisma, userId);
    const [user, settings, letterCount] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { ageGroup: true } }),
      this.prisma.userSettings.findUnique({ where: { userId } }),
      this.prisma.letter.count({ where: { boxId: box.id, status: 'visible' } }),
    ]);
    return {
      publicId: box.publicId,
      unlockRule: box.unlockRule,
      unlockAt: box.unlockAt?.toISOString() ?? null,
      birthdayMonth: box.birthdayMonth,
      birthdayDay: box.birthdayDay,
      signedOnly: settings?.lettersSignedOnly ?? false,
      telegramOnly: settings?.lettersTelegramOnly ?? false,
      filteredMode: this.isMinorUser(user.ageGroup),
      letterCount,
    };
  }

  async updateBox(
    userId: string,
    dto: UpdateLetterBoxDto,
    now = new Date(),
  ): Promise<LetterBoxDto> {
    const unlockAt = dto.unlockRule === 'date' ? this.parseFutureDate(dto.unlockAt, now) : null;
    let month: number | null = null;
    let day: number | null = null;
    if (dto.unlockRule === 'birthday') {
      if (
        !dto.birthdayMonth ||
        !dto.birthdayDay ||
        !isValidDay(dto.birthdayMonth, dto.birthdayDay)
      ) {
        throw new BadRequestException({
          code: 'BIRTHDAY_INVALID',
          message: 'Choose a valid day and month',
        });
      }
      month = dto.birthdayMonth;
      day = dto.birthdayDay;
    }
    await this.prisma.$transaction(async (tx) => {
      const box = await this.ensureBox(tx, userId);
      await tx.letterBox.update({
        where: { id: box.id },
        data: { unlockRule: dto.unlockRule, unlockAt, birthdayMonth: month, birthdayDay: day },
      });
      await tx.userSettings.upsert({
        where: { userId },
        create: {
          userId,
          lettersSignedOnly: dto.signedOnly,
          lettersTelegramOnly: dto.telegramOnly,
        },
        update: { lettersSignedOnly: dto.signedOnly, lettersTelegramOnly: dto.telegramOnly },
      });
      await this.recomputeOpensAt(tx, box.id);
    });
    return this.getMyBox(userId);
  }

  private parseFutureDate(value: string | undefined, now: Date): Date {
    const at = value ? new Date(value) : null;
    if (!at || Number.isNaN(at.getTime()) || at.getTime() <= now.getTime()) {
      throw new BadRequestException({
        code: 'UNLOCK_DATE_INVALID',
        message: 'Choose a date in the future',
      });
    }
    return at;
  }

  /** After a rule change every waiting letter follows the owner's new rule. */
  private async recomputeOpensAt(tx: Tx, boxId: string): Promise<void> {
    const box = await tx.letterBox.findUniqueOrThrow({ where: { id: boxId } });
    const rule = toRule(box);
    const letters = await tx.letter.findMany({
      where: { boxId, status: { in: ['visible', 'held'] } },
      select: { id: true, createdAt: true },
    });
    for (const letter of letters) {
      await tx.letter.update({
        where: { id: letter.id },
        data: { opensAt: opensAtFor(rule, letter.createdAt) },
      });
    }
  }

  /** Public data for the write screen; reveals nothing about blocks or restrictions. */
  async getPublicBox(publicId: string, viewerId: string | undefined): Promise<PublicLetterBoxDto> {
    const box = await this.prisma.letterBox.findUnique({
      where: { publicId },
      include: { owner: { select: { id: true, displayName: true, publicId: true, status: true } } },
    });
    if (!box || box.owner.status !== 'active')
      throw notFound('LETTER_BOX_NOT_FOUND', 'Letter box not found');
    const settings = await this.prisma.userSettings.findUnique({ where: { userId: box.owner.id } });
    return {
      publicId: box.publicId,
      ownerName: box.owner.displayName,
      ownerPublicId: box.owner.publicId,
      signedOnly: settings?.lettersSignedOnly ?? false,
      telegramOnly: settings?.lettersTelegramOnly ?? false,
      isOwner: box.owner.id === viewerId,
    };
  }

  // ------------------------------------------------------------------ writing

  /**
   * Writes a letter (TZ 4.2, 7.1). Rude text is rejected with a reason ("write it differently");
   * a high-risk verdict (or a medium one for a minor recipient) holds the letter for a moderator and
   * the sender is told nothing different.
   */
  async write(
    authorId: string,
    boxPublicId: string,
    dto: WriteLetterDto,
    now = new Date(),
  ): Promise<void> {
    await this.settings.assertGameEnabled('letters');
    const box = await this.prisma.letterBox.findUnique({
      where: { publicId: boxPublicId },
      include: { owner: { select: { id: true, status: true, ageGroup: true, lang: true } } },
    });
    if (!box || box.owner.status !== 'active')
      throw notFound('LETTER_BOX_NOT_FOUND', 'Letter box not found');
    if (box.ownerId === authorId) {
      throw new ForbiddenException({
        code: 'OWN_LETTER_BOX',
        message: 'You cannot write to yourself',
      });
    }
    if (await this.moderation.isRestricted(authorId, RESTRICT_LETTERS, now)) {
      throw new ForbiddenException({
        code: 'LETTERS_RESTRICTED',
        message: 'You cannot write letters for now',
      });
    }
    // Blocks are not revealed: the sender gets the same answer as for any refusal.
    if (await this.moderation.isBlockedEitherWay(box.ownerId, authorId)) {
      throw new ForbiddenException({
        code: 'LETTER_NOT_ALLOWED',
        message: 'This letter box does not accept letters',
      });
    }
    const [settings, author] = await Promise.all([
      this.prisma.userSettings.findUnique({ where: { userId: box.ownerId } }),
      this.prisma.user.findUniqueOrThrow({
        where: { id: authorId },
        select: { isTelegramVerified: true },
      }),
    ]);
    if (settings?.lettersSignedOnly && dto.anonymous) {
      throw new ConflictException({
        code: 'SIGNED_ONLY',
        message: 'This box accepts only signed letters',
      });
    }
    if (settings?.lettersTelegramOnly && !author.isTelegramVerified) {
      throw new ForbiddenException({
        code: 'TELEGRAM_REQUIRED',
        message: 'Connect Telegram to write here',
      });
    }

    const checked = await this.words.check(dto.body, { maxLength: LETTER_MAX_LENGTH });
    if (!checked.ok) {
      throw new BadRequestException({
        code: 'LETTER_REJECTED',
        message: 'Write it differently',
        details: { reasons: checked.reasons },
      });
    }
    const bodyHash = createHash('sha256').update(toCompactSkeleton(checked.text)).digest('hex');
    const since = new Date(now.getTime() - 86_400_000);
    const recent = await this.prisma.letter.findMany({
      where: { authorId, createdAt: { gt: since } },
      select: { boxId: true, bodyHash: true },
    });
    if (recent.some((l) => l.bodyHash === bodyHash)) {
      throw new BadRequestException({
        code: 'LETTER_REJECTED',
        message: 'Write it differently',
        details: { reasons: ['spam'] },
      });
    }
    if (
      recent.filter((l) => l.boxId === box.id).length >=
      (await this.settings.get('letters.per_box_per_day'))
    ) {
      throw new HttpException(
        { code: 'LETTER_LIMIT', message: 'Too many letters to this box today' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const verdict = await this.classifier.classify(checked.text, { lang: box.owner.lang });
    const recipientIsMinor = this.isMinorUser(box.owner.ageGroup);
    const held = verdict.risk === 'high' || (recipientIsMinor && verdict.risk === 'medium');

    await this.prisma.$transaction(async (tx) => {
      const created = await tx.letter.create({
        data: {
          boxId: box.id,
          authorId,
          anonymous: dto.anonymous,
          body: checked.text,
          status: held ? 'held' : 'visible',
          risk: verdict.risk,
          bodyHash,
          opensAt: opensAtFor(toRule(box), now),
        },
      });
      if (held) {
        await this.moderation.log(tx, {
          targetType: 'letter',
          targetId: created.id,
          action: 'held',
          reason: `classifier: ${verdict.categories.join(',') || verdict.risk}`,
          after: { status: 'held', risk: verdict.risk },
        });
      }
    });
    await this.shareEvents.record({
      objectType: 'letter_box',
      objectId: boxPublicId,
      event: 'write',
      userId: authorId,
      refUserId: await this.shareEvents.userIdByPublicId(dto.ref),
      src: dto.src,
    });
  }

  // ------------------------------------------------------------------ the inbox

  async inbox(userId: string, now = new Date()): Promise<InboxDto> {
    const box = await this.ensureBox(this.prisma, userId);
    const rule = toRule(box);
    const friendsPlayed = rule.unlockRule === 'friends' ? await this.friendsPlayed(userId) : 0;
    const letters = await this.prisma.letter.findMany({
      where: {
        boxId: box.id,
        status: 'visible',
        // The recipient blocked this author: their letters disappear (TZ 7.1).
        author: { blocksReceived: { none: { blockerId: userId } } },
      },
      orderBy: { createdAt: 'desc' },
      take: INBOX_LIMIT,
      include: { author: { select: { displayName: true } } },
    });
    return {
      unlockRule: box.unlockRule,
      friendsPlayed,
      friendsNeeded: FRIENDS_TO_UNLOCK,
      letters: letters.map((l) => {
        const open = isOpen(rule, l, friendsPlayed, now);
        return {
          id: l.id,
          state: open ? 'open' : 'locked',
          anonymous: l.anonymous,
          createdAt: l.createdAt.toISOString(),
          body: open ? l.body : null,
          authorName: open && !l.anonymous ? l.author.displayName : null,
          opensAt: open ? null : (l.opensAt?.toISOString() ?? null),
          words: open ? null : revealedWords(l.id, l.body, l.createdAt, now),
        };
      }),
    };
  }

  /** Distinct friends who played any of the owner's tests (Q5). */
  async friendsPlayed(ownerId: string): Promise<number> {
    const rows = await this.prisma.quizAnswer.groupBy({
      by: ['userId'],
      where: { quiz: { authorId: ownerId, status: { not: 'deleted' } }, userId: { not: ownerId } },
    });
    return rows.length;
  }

  // ------------------------------------------------------------------ recipient actions

  private async ownedLetter(userId: string, letterId: string) {
    const letter = await this.prisma.letter.findFirst({
      where: { id: letterId, box: { ownerId: userId }, status: 'visible' },
    });
    if (!letter) throw notFound('LETTER_NOT_FOUND', 'Letter not found');
    return letter;
  }

  /** The recipient takes a letter out of the box (TZ 4.2). */
  async remove(userId: string, letterId: string): Promise<void> {
    const letter = await this.ownedLetter(userId, letterId);
    await this.prisma.letter.update({ where: { id: letter.id }, data: { status: 'removed' } });
  }

  async report(
    userId: string,
    letterId: string,
    reason: Parameters<ModerationService['report']>[3],
  ) {
    const letter = await this.ownedLetter(userId, letterId);
    return this.moderation.report(userId, 'letter', letter.id, reason);
  }

  /** "Block this person" on a letter: works without ever telling the recipient who wrote it. */
  async blockAuthor(userId: string, letterId: string): Promise<void> {
    const letter = await this.ownedLetter(userId, letterId);
    await this.moderation.blockById(userId, letter.authorId);
  }

  // ------------------------------------------------------------------ helpers

  private isMinorUser(ageGroup: string | null): boolean {
    return ageGroup !== null && isMinor(ageGroup as AgeGroup);
  }

  /**
   * Guest → Telegram merge (TZ 3.1, Q8): boxes, letters, reports, blocks and restrictions move to the
   * surviving profile. If both profiles had a box, the guest's letters go into the surviving one.
   */
  private async mergeUsers(tx: Tx, from: string, to: string): Promise<Record<string, number>> {
    const [fromBox, toBox] = await Promise.all([
      tx.letterBox.findUnique({ where: { ownerId: from } }),
      tx.letterBox.findUnique({ where: { ownerId: to } }),
    ]);
    let boxLetters = 0;
    if (fromBox && toBox) {
      boxLetters = (
        await tx.letter.updateMany({ where: { boxId: fromBox.id }, data: { boxId: toBox.id } })
      ).count;
      await tx.letterBox.delete({ where: { id: fromBox.id } });
      await this.recomputeOpensAt(tx, toBox.id);
    } else if (fromBox) {
      await tx.letterBox.update({ where: { id: fromBox.id }, data: { ownerId: to } });
    }
    const written = await tx.letter.updateMany({
      where: { authorId: from },
      data: { authorId: to },
    });
    // A merge can leave a letter the person wrote to themselves: drop it.
    await tx.letter.deleteMany({ where: { authorId: to, box: { ownerId: to } } });

    // Reports: one per person and target.
    const mine = await tx.report.findMany({
      where: { reporterId: to },
      select: { targetType: true, targetId: true },
    });
    const have = new Set(mine.map((r) => `${r.targetType}:${r.targetId}`));
    const theirs = await tx.report.findMany({ where: { reporterId: from } });
    const movable = theirs
      .filter((r) => !have.has(`${r.targetType}:${r.targetId}`))
      .map((r) => r.id);
    await tx.report.updateMany({ where: { id: { in: movable } }, data: { reporterId: to } });
    await tx.report.deleteMany({ where: { reporterId: from } });

    // Blocks in both directions, without duplicates or self-blocks.
    const blocks = await tx.userBlock.findMany({
      where: { OR: [{ blockerId: from }, { blockedId: from }] },
    });
    await tx.userBlock.deleteMany({ where: { id: { in: blocks.map((b) => b.id) } } });
    const pairs = blocks
      .map((b) => ({
        blockerId: b.blockerId === from ? to : b.blockerId,
        blockedId: b.blockedId === from ? to : b.blockedId,
      }))
      .filter((b) => b.blockerId !== b.blockedId);
    if (pairs.length > 0) await tx.userBlock.createMany({ data: pairs, skipDuplicates: true });

    const restrictions = await tx.userRestriction.updateMany({
      where: { userId: from },
      data: { userId: to },
    });
    return { letters: boxLetters + written.count, restrictions: restrictions.count };
  }
}
