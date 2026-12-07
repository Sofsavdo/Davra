import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { pepperedHash, randomToken } from '../../common/crypto';
import { signJwt } from '../../common/jwt';
import { type EnvVars } from '../../config/env';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

type Tx = Prisma.TransactionClient;

export interface ClientContext {
  clientDeviceId: string;
  ip: string;
  userAgent?: string;
}

export interface IssuedTokens {
  accessToken: string;
  accessTokenExpiresIn: number;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
}

/** Access/refresh token lifecycle (TZ 7.3): access JWT 1 h, refresh 30 d bound to a device, rotated on use. */
@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<EnvVars, true>,
  ) {}

  hash(value: string): string {
    return pepperedHash(this.config.get('TOKEN_PEPPER', { infer: true }), value);
  }

  /** Records the device and opens a new session family. */
  async issue(tx: Tx, userId: string, client: ClientContext): Promise<IssuedTokens> {
    const device = await tx.userDevice.upsert({
      where: { userId_clientDeviceId: { userId, clientDeviceId: client.clientDeviceId } },
      create: {
        userId,
        clientDeviceId: client.clientDeviceId,
        userAgent: client.userAgent,
        ipHash: this.hash(`ip:${client.ip}`),
      },
      update: {
        userAgent: client.userAgent,
        ipHash: this.hash(`ip:${client.ip}`),
        lastSeenAt: new Date(),
      },
    });
    await tx.user.update({ where: { id: userId }, data: { lastActiveAt: new Date() } });
    const { sessionId: _sessionId, ...tokens } = await this.createSession(
      tx,
      userId,
      device.id,
      randomUUID(),
    );
    return tokens;
  }

  /**
   * Rotates a refresh token. A token that was already rotated is a sign of theft: the whole
   * family is revoked so both the thief and the owner must sign in again.
   */
  async refresh(
    refreshToken: string,
    clientDeviceId: string,
  ): Promise<{ userId: string; tokens: IssuedTokens }> {
    const invalid = () =>
      new UnauthorizedException({ code: 'REFRESH_INVALID', message: 'Sign in again' });
    const session = await this.prisma.userSession.findUnique({
      where: { refreshTokenHash: this.hash(refreshToken) },
      include: { device: true, user: { select: { status: true } } },
    });
    if (!session || session.device.clientDeviceId !== clientDeviceId) throw invalid();
    if (session.revokedAt) {
      if (session.replacedById) await this.revokeFamily(session.familyId);
      throw invalid();
    }
    if (session.expiresAt <= new Date()) throw invalid();
    if (session.user.status === 'merged') throw invalid();
    if (session.user.status === 'blocked') {
      throw new ForbiddenException({ code: 'USER_BLOCKED', message: 'Account is blocked' });
    }

    return this.prisma.$transaction(async (tx) => {
      const { sessionId, ...tokens } = await this.createSession(
        tx,
        session.userId,
        session.deviceId,
        session.familyId,
      );
      // Conditional update: if a parallel request rotated it first, this is reuse.
      const { count } = await tx.userSession.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { revokedAt: new Date(), replacedById: sessionId },
      });
      if (count === 0) throw invalid();
      await tx.user.update({ where: { id: session.userId }, data: { lastActiveAt: new Date() } });
      return { userId: session.userId, tokens };
    });
  }

  async revoke(sessionId: string): Promise<void> {
    await this.prisma.userSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async revokeFamily(familyId: string): Promise<void> {
    await this.prisma.userSession.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async createSession(
    tx: Tx,
    userId: string,
    deviceId: string,
    familyId: string,
  ): Promise<IssuedTokens & { sessionId: string }> {
    const user = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      select: { isTelegramVerified: true },
    });
    const refreshToken = randomToken(32);
    const refreshTokenExpiresAt = new Date(
      Date.now() + this.config.get('REFRESH_TOKEN_TTL_DAYS', { infer: true }) * 86_400_000,
    );
    const session = await tx.userSession.create({
      data: {
        userId,
        deviceId,
        familyId,
        refreshTokenHash: this.hash(refreshToken),
        expiresAt: refreshTokenExpiresAt,
      },
    });
    const ttl = this.config.get('ACCESS_TOKEN_TTL_SEC', { infer: true });
    const iat = Math.floor(Date.now() / 1000);
    const accessToken = signJwt(
      { sub: userId, sid: session.id, tgv: user.isTelegramVerified, iat, exp: iat + ttl },
      this.config.get('JWT_SECRET', { infer: true }),
    );
    return {
      accessToken,
      accessTokenExpiresIn: ttl,
      refreshToken,
      refreshTokenExpiresAt,
      sessionId: session.id,
    };
  }
}
