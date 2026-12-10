import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { isOpen, revealedWords, tashkentDayStart } from './letter-unlock';
import { LettersService } from './letters.service';

const BATCH = 500;

/**
 * Daily word reveal reminder (TZ 4.2): the reveal itself is computed on read, so no data changes at
 * night; this job only brings people back by telling them a new word is open in a locked letter.
 */
@Injectable()
export class LettersDailyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly letters: LettersService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Returns how many people were notified (before caps and reachability are applied). */
  async run(now = new Date()): Promise<number> {
    let notified = 0;
    let cursor: string | undefined;
    for (;;) {
      const boxes = await this.prisma.letterBox.findMany({
        where: { letters: { some: { status: 'visible' } } },
        orderBy: { id: 'asc' },
        take: BATCH,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
        include: {
          letters: {
            where: { status: 'visible', createdAt: { lt: tashkentDayStart(now) } },
            select: { id: true, body: true, createdAt: true, opensAt: true },
            take: 50,
          },
        },
      });
      if (boxes.length === 0) return notified;
      cursor = boxes[boxes.length - 1]!.id;
      for (const box of boxes) {
        const friends =
          box.unlockRule === 'friends' ? await this.letters.friendsPlayed(box.ownerId) : 0;
        const waiting = box.letters.some(
          (l) =>
            !isOpen(box, l, friends, now) &&
            revealedWords(l.id, l.body, l.createdAt, now).includes(null),
        );
        if (!waiting) continue;
        await this.notifications.notify(box.ownerId, 'letter_word', {}, now);
        notified++;
      }
    }
  }
}
