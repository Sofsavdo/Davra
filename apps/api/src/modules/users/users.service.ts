import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  type Prisma,
  type TelegramIdentity,
  type User,
  type UserStatus,
} from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { filterText } from '../moderation/text-filter';
import { type ConsentDto, type MeDto, type UpdateMeDto } from './users.dto';

type Tx = Prisma.TransactionClient;

/** Current version of the legal texts; bump when terms or privacy policy change (TZ 10.1). */
export const LEGAL_VERSION = '2026-12';

export const DISPLAY_NAME_MAX = 32;

export function toMeDto(user: User & { telegramIdentity?: TelegramIdentity | null }): MeDto {
  return {
    id: user.id,
    publicId: user.publicId,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl ?? undefined,
    lang: user.lang,
    regionCode: user.regionCode ?? undefined,
    ageGroup: user.ageGroup ?? undefined,
    heroGender: user.heroGender ?? undefined,
    status: user.status,
    isTelegramVerified: user.isTelegramVerified,
    telegram: user.telegramIdentity
      ? {
          username: user.telegramIdentity.username ?? undefined,
          isPremium: user.telegramIdentity.isPremium,
        }
      : undefined,
    createdAt: user.createdAt.toISOString(),
  };
}

/** Runs the moderation filter on a display name; throws a 422 the UI can translate. */
export function moderateDisplayName(name: string): string {
  const result = filterText(name, { maxLength: DISPLAY_NAME_MAX });
  if (!result.ok) {
    throw new BadRequestException({
      code: 'NAME_REJECTED',
      message: 'This name cannot be used',
      details: { reasons: result.reasons },
    });
  }
  return result.text;
}

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async getMe(userId: string): Promise<MeDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { telegramIdentity: true },
    });
    if (!user) throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'User not found' });
    return toMeDto(user);
  }

  async updateMe(userId: string, dto: UpdateMeDto): Promise<MeDto> {
    const data: Prisma.UserUpdateInput = {};
    if (dto.displayName !== undefined) data.displayName = moderateDisplayName(dto.displayName);
    if (dto.lang !== undefined) data.lang = dto.lang;
    if (dto.regionCode !== undefined) data.regionCode = dto.regionCode;
    if (dto.ageGroup !== undefined) data.ageGroup = dto.ageGroup;
    if (dto.heroGender !== undefined) data.heroGender = dto.heroGender;
    await this.prisma.user.update({ where: { id: userId }, data });
    return this.getMe(userId);
  }

  async recordConsents(tx: Tx, userId: string, consents: ConsentDto[]): Promise<void> {
    if (consents.length === 0) return;
    await tx.userConsent.createMany({
      data: consents.map((c) => ({
        userId,
        kind: c.kind,
        granted: c.granted,
        version: LEGAL_VERSION,
      })),
    });
    const ads = consents.find((c) => c.kind === 'ads');
    if (ads) {
      await tx.userSettings.upsert({
        where: { userId },
        create: { userId, adsOptOut: !ads.granted },
        update: { adsOptOut: !ads.granted },
      });
    }
  }

  async addConsent(userId: string, consent: ConsentDto): Promise<void> {
    await this.prisma.$transaction((tx) => this.recordConsents(tx, userId, [consent]));
  }

  async grantWriteAccess(userId: string): Promise<void> {
    await this.prisma.telegramIdentity.updateMany({
      where: { userId },
      data: { writeAccessAt: new Date(), botBlockedAt: null },
    });
  }

  /** Changes a user's status and appends the change to user_status_history (TZ 3.4). */
  async changeStatus(
    tx: Tx,
    userId: string,
    toStatus: UserStatus,
    reason: string,
    actorAdminId?: string,
  ): Promise<void> {
    const user = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      select: { status: true },
    });
    if (user.status === toStatus) return;
    await tx.user.update({ where: { id: userId }, data: { status: toStatus } });
    await tx.userStatusHistory.create({
      data: { userId, fromStatus: user.status, toStatus, reason, actorAdminId },
    });
  }

  /**
   * Deletion request (TZ 3.4): the account is marked now; a scheduled job (M5) erases personal
   * data after 30 days and keeps only aggregates.
   */
  async requestDeletion(userId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.changeStatus(tx, userId, 'deletion_requested', 'requested by user');
      // TODO(TZ 3.4): M5 erasure job anonymizes the profile 30 days after this request.
    });
  }
}
