import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { type Prisma } from '../../generated/prisma/client';

type Tx = Prisma.TransactionClient;

/**
 * A module that owns user data implements this to move its rows from one user to another
 * during a guest → Telegram merge (TZ 3.1). Each participant runs inside the merge transaction.
 * Lists are moved (never dropped); journals are re-pointed, not rewritten.
 */
export interface MergeParticipant {
  readonly name: string;
  merge(tx: Tx, fromUserId: string, toUserId: string): Promise<Record<string, number>>;
}

@Injectable()
export class UserMergeService {
  private readonly logger = new Logger(UserMergeService.name);
  private readonly participants: MergeParticipant[] = [];

  register(participant: MergeParticipant): void {
    if (this.participants.some((p) => p.name === participant.name)) return;
    this.participants.push(participant);
  }

  /**
   * Merges `fromUserId` into `toUserId` inside `tx`. Both rows are locked in a stable order,
   * so two concurrent merges cannot interleave.
   */
  async merge(tx: Tx, fromUserId: string, toUserId: string): Promise<void> {
    if (fromUserId === toUserId) return;
    const [first, second] = [fromUserId, toUserId].sort();
    await tx.$queryRaw`SELECT id FROM users WHERE id IN (${first}::uuid, ${second}::uuid) ORDER BY id FOR UPDATE`;

    const [from, to] = await Promise.all([
      tx.user.findUniqueOrThrow({ where: { id: fromUserId } }),
      tx.user.findUniqueOrThrow({ where: { id: toUserId } }),
    ]);
    if (from.status === 'merged' || to.status === 'merged') {
      throw new ConflictException({
        code: 'ALREADY_MERGED',
        message: 'Profile was already merged',
      });
    }

    const summary: Record<string, Record<string, number>> = {};
    for (const participant of this.participants) {
      summary[participant.name] = await participant.merge(tx, fromUserId, toUserId);
    }

    // Scalars (open question Q8): the surviving profile keeps its own values; gaps are filled from the guest.
    await tx.user.update({
      where: { id: toUserId },
      data: {
        regionCode: to.regionCode ?? from.regionCode,
        ageGroup: to.ageGroup ?? from.ageGroup,
        signupSrc: to.signupSrc ?? from.signupSrc,
        signupRefUserId: to.signupRefUserId ?? from.signupRefUserId,
      },
    });
    await tx.user.update({
      where: { id: fromUserId },
      data: { status: 'merged', mergedIntoId: toUserId },
    });
    await tx.userStatusHistory.create({
      data: {
        userId: fromUserId,
        fromStatus: from.status,
        toStatus: 'merged',
        reason: `merged into ${toUserId}`,
      },
    });
    // The guest's sessions die with the merge; its guest identity stays and resolves via merged_into_id.
    await tx.userSession.updateMany({
      where: { userId: fromUserId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await tx.userMerge.create({ data: { fromUserId, toUserId, summary } });
    this.logger.log(`Merged user ${fromUserId} into ${toUserId}`);
  }
}
