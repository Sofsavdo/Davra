import { AdsService } from '../ads/ads.service';
import { AnalyticsService } from '../analytics/analytics.service';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  generateRecoveryCode,
  newPublicId,
  normalizeRecoveryCode,
  randomToken,
} from '../../common/crypto';
import { type EnvVars } from '../../config/env';
import { type Prisma, type User } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { filterText } from '../moderation/text-filter';
import { UserMergeService } from '../users/user-merge.service';
import {
  DISPLAY_NAME_MAX,
  moderateDisplayName,
  toMeDto,
  UsersService,
} from '../users/users.service';
import {
  type AuthResponseDto,
  type GuestAuthDto,
  type LinkStartResponseDto,
  type TelegramAuthDto,
  type TelegramLinkDto,
} from './auth.dto';
import { type ClientContext, SessionService } from './session.service';
import { type TelegramUserData, verifyInitData, verifyLoginWidget } from './telegram-auth';

type Tx = Prisma.TransactionClient;

const LINK_TOKEN_TTL_MS = 15 * 60_000;
const MAX_MERGE_HOPS = 5;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<EnvVars, true>,
    private readonly sessions: SessionService,
    private readonly users: UsersService,
    private readonly merges: UserMergeService,
    private readonly analytics: AnalyticsService,
    private readonly ads: AdsService,
  ) {}

  // ---------------------------------------------------------------- guest (TZ 3.1)

  /**
   * Resumes the guest profile of a known guest token, or creates a new guest profile.
   * Creation needs only a name: no login, password or phone (TZ 3.1).
   */
  async guest(
    dto: GuestAuthDto,
    client: ClientContext,
    cookieGuestToken?: string,
  ): Promise<AuthResponseDto> {
    const existingToken = dto.guestToken ?? cookieGuestToken;
    if (existingToken) {
      const identity = await this.prisma.guestIdentity.findUnique({
        where: { tokenHash: this.sessions.hash(existingToken) },
      });
      if (identity) {
        const user = await this.resolveMerged(this.prisma, identity.userId);
        this.assertNotBlocked(user);
        await this.prisma.guestIdentity.update({
          where: { id: identity.id },
          data: { lastSeenAt: new Date() },
        });
        return this.respond(user.id, client);
      }
      // Unknown token (e.g. storage from another environment): fall through and create a new profile.
    }

    if (!dto.name)
      throw new BadRequestException({ code: 'NAME_REQUIRED', message: 'Name is required' });
    if (dto.acceptTerms !== true) {
      throw new BadRequestException({ code: 'TERMS_REQUIRED', message: 'Terms must be accepted' });
    }
    const displayName = moderateDisplayName(dto.name);
    const refUserId = dto.ref ? await this.existingUserId(dto.ref) : undefined;
    // Ad network test group (Q13): never allowed to break a sign-up.
    const adGroup = await this.ads.groupFor(dto.deviceId).catch(() => null);
    const guestToken = randomToken(32);
    const recoveryCode = generateRecoveryCode();

    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          publicId: newPublicId(),
          displayName,
          lang: dto.lang ?? 'uz',
          regionCode: dto.regionCode,
          ageGroup: dto.ageGroup,
          signupSrc: dto.src,
          signupRefUserId: refUserId,
          adGroup,
        },
      });
      this.analytics.emit('signup', {
        userId: user.id,
        src: dto.src ?? null,
        platform: 'web',
        props: { referred: refUserId !== undefined },
      });
      await tx.guestIdentity.create({
        data: {
          userId: user.id,
          tokenHash: this.sessions.hash(guestToken),
          recoveryCodeHash: this.recoveryHash(recoveryCode),
        },
      });
      await tx.userSettings.create({ data: { userId: user.id } });
      await this.users.recordConsents(tx, user.id, [
        { kind: 'terms', granted: true },
        { kind: 'privacy', granted: true },
        ...(dto.adsConsent === undefined
          ? []
          : [{ kind: 'ads' as const, granted: dto.adsConsent }]),
      ]);
      await tx.userStatusHistory.create({
        data: { userId: user.id, toStatus: 'active', reason: 'guest created' },
      });
      return this.respondTx(tx, user.id, client, { guestToken, recoveryCode });
    });
  }

  /**
   * Restores a guest profile on a new browser with the 6-character recovery code (TZ 3.1).
   * Both the guest token and the code are rotated. Telegram-verified profiles are not
   * recoverable by code: they hold prizes, so they sign in through Telegram only.
   */
  async recover(code: string, client: ClientContext): Promise<AuthResponseDto> {
    const normalized = normalizeRecoveryCode(code);
    const invalid = new UnauthorizedException({
      code: 'RECOVERY_INVALID',
      message: 'Code not found',
    });
    if (!/^[A-Z0-9]{6}$/.test(normalized)) throw invalid;
    const identity = await this.prisma.guestIdentity.findUnique({
      where: { recoveryCodeHash: this.recoveryHash(normalized) },
    });
    if (!identity) throw invalid;
    const user = await this.resolveMerged(this.prisma, identity.userId);
    this.assertNotBlocked(user);
    if (user.isTelegramVerified) {
      throw new ConflictException({ code: 'USE_TELEGRAM', message: 'Sign in with Telegram' });
    }

    const guestToken = randomToken(32);
    const recoveryCode = generateRecoveryCode();
    return this.prisma.$transaction(async (tx) => {
      await tx.guestIdentity.update({
        where: { id: identity.id },
        data: {
          tokenHash: this.sessions.hash(guestToken),
          recoveryCodeHash: this.recoveryHash(recoveryCode),
          lastSeenAt: new Date(),
        },
      });
      return this.respondTx(tx, user.id, client, { guestToken, recoveryCode });
    });
  }

  /** Issues a new recovery code for the signed-in guest; the old one stops working. */
  async regenerateRecoveryCode(userId: string): Promise<string> {
    const recoveryCode = generateRecoveryCode();
    const { count } = await this.prisma.guestIdentity.updateMany({
      where: { userId },
      data: { recoveryCodeHash: this.recoveryHash(recoveryCode) },
    });
    if (count === 0)
      throw new ConflictException({ code: 'NOT_A_GUEST', message: 'No guest profile' });
    return recoveryCode;
  }

  // ---------------------------------------------------------------- Telegram (TZ 3.2)

  /**
   * Mini App sign-in. initData is verified on the server only; when this device also has a
   * guest profile, it is merged into the Telegram profile (TZ 3.1).
   */
  async telegram(
    dto: TelegramAuthDto,
    client: ClientContext,
    cookieGuestToken?: string,
  ): Promise<AuthResponseDto> {
    const tgUser = this.verifyInitDataOrThrow(dto.initData);
    const guestToken = dto.guestToken ?? cookieGuestToken;
    const guestIdentity = guestToken
      ? await this.prisma.guestIdentity.findUnique({
          where: { tokenHash: this.sessions.hash(guestToken) },
        })
      : null;

    return this.prisma.$transaction(async (tx) => {
      const guest = guestIdentity ? await this.resolveMerged(tx, guestIdentity.userId) : null;
      const userId = await this.attachTelegram(
        tx,
        tgUser,
        guest && !guest.isTelegramVerified ? guest : null,
      );
      return this.respondTx(tx, userId, client);
    });
  }

  /** Starts the bot deep-link flow for a web guest (open question Q9). */
  async startLink(userId: string): Promise<LinkStartResponseDto> {
    const token = randomToken(32); // 43 chars; "link_" + token fits the 64-char start parameter.
    const expiresAt = new Date(Date.now() + LINK_TOKEN_TTL_MS);
    await this.prisma.telegramLinkToken.create({
      data: { tokenHash: this.sessions.hash(token), userId, expiresAt },
    });
    const bot = this.config.get('TELEGRAM_BOT_USERNAME', { infer: true });
    return {
      url: `https://t.me/${bot}?start=link_${token}`,
      linkToken: token,
      expiresAt: expiresAt.toISOString(),
    };
  }

  /** Called by the bot (M3) when the user presses Start on a `link_<token>` deep link. */
  async confirmLink(token: string, tgUser: TelegramUserData): Promise<boolean> {
    const { count } = await this.prisma.telegramLinkToken.updateMany({
      where: {
        tokenHash: this.sessions.hash(token),
        confirmedAt: null,
        expiresAt: { gt: new Date() },
      },
      data: {
        confirmedAt: new Date(),
        telegramId: BigInt(tgUser.id),
        telegramData: tgUser as unknown as Prisma.InputJsonValue,
      },
    });
    return count === 1;
  }

  /**
   * Links Telegram to the signed-in user (TZ 3.1). If that Telegram account already has a
   * profile, the current profile is merged into it and the response signs into the survivor.
   */
  async link(
    userId: string,
    dto: TelegramLinkDto,
    client: ClientContext,
  ): Promise<AuthResponseDto> {
    const tgUser = await this.resolveLinkTelegramUser(userId, dto);
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        include: { telegramIdentity: true },
      });
      if (current.telegramIdentity) {
        if (current.telegramIdentity.telegramId !== BigInt(tgUser.id)) {
          throw new ConflictException({
            code: 'ALREADY_LINKED',
            message: 'Another Telegram account is linked',
          });
        }
        return this.respondTx(tx, userId, client);
      }
      const survivorId = await this.attachTelegram(tx, tgUser, current);
      return this.respondTx(tx, survivorId, client);
    });
  }

  // ---------------------------------------------------------------- sessions

  async refresh(refreshToken: string, clientDeviceId: string): Promise<AuthResponseDto> {
    const { userId, tokens } = await this.sessions.refresh(refreshToken, clientDeviceId);
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { telegramIdentity: true },
    });
    return { user: toMeDto(user), ...this.publicTokens(tokens) };
  }

  logout(sessionId: string): Promise<void> {
    return this.sessions.revoke(sessionId);
  }

  // ---------------------------------------------------------------- internals

  /**
   * Ensures a profile owns this Telegram account and returns its id.
   * - Known Telegram account: refresh its fields; merge `guest` into it when given.
   * - New Telegram account with a guest: the guest becomes Telegram-verified.
   * - New Telegram account, no guest: a new profile is created.
   */
  private async attachTelegram(
    tx: Tx,
    tgUser: TelegramUserData,
    guest: User | null,
  ): Promise<string> {
    const telegramId = BigInt(tgUser.id);
    const identityData = {
      username: tgUser.username ?? null,
      firstName: tgUser.firstName ?? null,
      lastName: tgUser.lastName ?? null,
      languageCode: tgUser.languageCode ?? null,
      isPremium: tgUser.isPremium ?? false,
      photoUrl: tgUser.photoUrl ?? null,
      ...(tgUser.allowsWriteToPm ? { writeAccessAt: new Date() } : {}),
    };
    const existing = await tx.telegramIdentity.findUnique({ where: { telegramId } });

    if (existing) {
      const owner = await this.resolveMerged(tx, existing.userId);
      this.assertNotBlocked(owner);
      await tx.telegramIdentity.update({ where: { id: existing.id }, data: identityData });
      if (guest && guest.id !== owner.id && guest.status !== 'merged') {
        await this.merges.merge(tx, guest.id, owner.id);
      }
      return owner.id;
    }

    if (guest) {
      this.assertNotBlocked(guest);
      await tx.telegramIdentity.create({ data: { userId: guest.id, telegramId, ...identityData } });
      await tx.user.update({ where: { id: guest.id }, data: { isTelegramVerified: true } });
      return guest.id;
    }

    const user = await tx.user.create({
      data: {
        publicId: newPublicId(),
        displayName: this.telegramDisplayName(tgUser),
        // Uzbek unless the person picks another language: Telegram's language_code is often Russian.
        lang: 'uz',
        isTelegramVerified: true,
        signupSrc: 'telegram',
      },
    });
    this.analytics.emit('signup', {
      userId: user.id,
      src: 'telegram',
      platform: 'miniapp',
      props: { referred: false },
    });
    await tx.telegramIdentity.create({ data: { userId: user.id, telegramId, ...identityData } });
    await tx.userSettings.create({ data: { userId: user.id } });
    await tx.userStatusHistory.create({
      data: { userId: user.id, toStatus: 'active', reason: 'telegram sign-in' },
    });
    // TODO(TZ 10.1): Q32 — consent for Telegram-first users is recorded when they first create content.
    return user.id;
  }

  private async resolveLinkTelegramUser(
    userId: string,
    dto: TelegramLinkDto,
  ): Promise<TelegramUserData> {
    if (dto.initData) return this.verifyInitDataOrThrow(dto.initData);
    if (dto.widget) {
      const result = verifyLoginWidget(
        dto.widget,
        this.config.get('TELEGRAM_BOT_TOKEN', { infer: true }),
        this.config.get('TELEGRAM_INIT_DATA_MAX_AGE_SEC', { infer: true }),
      );
      if (!result.ok)
        throw new UnauthorizedException({
          code: 'TELEGRAM_INVALID',
          message: 'Invalid Telegram data',
        });
      return result.data;
    }
    if (dto.linkToken) {
      const hash = this.sessions.hash(dto.linkToken);
      const token = await this.prisma.telegramLinkToken.findUnique({ where: { tokenHash: hash } });
      if (!token || token.userId !== userId || token.expiresAt <= new Date() || token.consumedAt) {
        throw new UnauthorizedException({
          code: 'LINK_INVALID',
          message: 'Link expired, start again',
        });
      }
      if (!token.confirmedAt || !token.telegramData) {
        throw new ConflictException({
          code: 'LINK_PENDING',
          message: 'Open the bot and press Start',
        });
      }
      const { count } = await this.prisma.telegramLinkToken.updateMany({
        where: { id: token.id, consumedAt: null },
        data: { consumedAt: new Date() },
      });
      if (count === 0)
        throw new UnauthorizedException({ code: 'LINK_INVALID', message: 'Link already used' });
      return token.telegramData as unknown as TelegramUserData;
    }
    throw new BadRequestException({
      code: 'TELEGRAM_DATA_REQUIRED',
      message: 'initData, widget or linkToken',
    });
  }

  private verifyInitDataOrThrow(initData: string): TelegramUserData {
    const result = verifyInitData(
      initData,
      this.config.get('TELEGRAM_BOT_TOKEN', { infer: true }),
      this.config.get('TELEGRAM_INIT_DATA_MAX_AGE_SEC', { infer: true }),
    );
    if (!result.ok) {
      throw new UnauthorizedException({
        code: result.reason === 'expired' ? 'TELEGRAM_EXPIRED' : 'TELEGRAM_INVALID',
        message: 'Invalid Telegram data',
      });
    }
    return result.data.user;
  }

  /** Follows merged_into_id so old guest tokens and identities lead to the surviving profile. */
  private async resolveMerged(db: Tx | PrismaService, userId: string): Promise<User> {
    let user = await db.user.findUniqueOrThrow({ where: { id: userId } });
    for (
      let hop = 0;
      user.status === 'merged' && user.mergedIntoId && hop < MAX_MERGE_HOPS;
      hop++
    ) {
      user = await db.user.findUniqueOrThrow({ where: { id: user.mergedIntoId } });
    }
    return user;
  }

  private assertNotBlocked(user: User): void {
    if (user.status === 'blocked') {
      throw new ForbiddenException({ code: 'USER_BLOCKED', message: 'Account is blocked' });
    }
  }

  private telegramDisplayName(tgUser: TelegramUserData): string {
    for (const candidate of [tgUser.firstName, tgUser.username]) {
      if (!candidate) continue;
      const result = filterText(candidate, { maxLength: DISPLAY_NAME_MAX });
      if (result.ok) return result.text;
    }
    // A neutral placeholder the user can change in the profile.
    return `Davra ${String(tgUser.id).slice(-4)}`;
  }

  private async existingUserId(publicId: string): Promise<string | undefined> {
    const user = await this.prisma.user.findUnique({ where: { publicId }, select: { id: true } });
    return user?.id;
  }

  private recoveryHash(code: string): string {
    return this.sessions.hash(`recovery:${code}`);
  }

  private async respond(userId: string, client: ClientContext): Promise<AuthResponseDto> {
    return this.prisma.$transaction((tx) => this.respondTx(tx, userId, client));
  }

  private async respondTx(
    tx: Tx,
    userId: string,
    client: ClientContext,
    extras: { guestToken?: string; recoveryCode?: string } = {},
  ): Promise<AuthResponseDto> {
    const tokens = await this.sessions.issue(tx, userId, client);
    const user = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      include: { telegramIdentity: true },
    });
    return { user: toMeDto(user), ...this.publicTokens(tokens), ...extras };
  }

  private publicTokens(tokens: {
    accessToken: string;
    accessTokenExpiresIn: number;
    refreshToken: string;
  }) {
    return {
      accessToken: tokens.accessToken,
      accessTokenExpiresIn: tokens.accessTokenExpiresIn,
      refreshToken: tokens.refreshToken,
    };
  }
}
