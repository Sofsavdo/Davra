import {
  Body,
  Controller,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { hmacSha256, safeEqual } from '../../common/crypto';
import { type EnvVars } from '../../config/env';
import { PrismaService } from '../../prisma/prisma.service';
import { open } from '../../common/secret-box';
import { PrizeLifecycleService } from './prize-lifecycle.service';

class RedeemedDto {
  @IsString() @MinLength(1) @MaxLength(128) code!: string;
}

/**
 * The sponsor tells us a code was used (TZ 6.2, 6.7). The body carries only the code; the signature
 * is `hex(HMAC-SHA256(secret, code))` in `X-Davra-Signature`, with the secret issued per prize.
 */
@ApiTags('prizes')
@Controller('webhooks/prizes')
export class PrizeWebhookController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lifecycle: PrizeLifecycleService,
    private readonly config: ConfigService<EnvVars, true>,
  ) {}

  @Post(':prizeId/redeemed')
  @HttpCode(200)
  async redeemed(
    @Param('prizeId', ParseUUIDPipe) prizeId: string,
    @Body() dto: RedeemedDto,
    @Headers('x-davra-signature') signature: string | undefined,
  ) {
    const prize = await this.prisma.prize.findUnique({
      where: { id: prizeId },
      select: { webhookSecretEnc: true },
    });
    // One answer for "no such prize", "no secret" and "bad signature": nothing to probe.
    const denied = new UnauthorizedException({
      code: 'WEBHOOK_SIGNATURE_INVALID',
      message: 'Invalid signature',
    });
    if (!prize?.webhookSecretEnc || !signature) throw denied;
    const secret = open(
      prize.webhookSecretEnc,
      this.config.get('TOKEN_PEPPER', { infer: true }),
      'prize-webhook-secret',
      'admin-totp-secret',
    );
    const expected = hmacSha256(secret, dto.code).toString('hex');
    if (!safeEqual(expected, signature.toLowerCase())) throw denied;
    return this.lifecycle.redeemByCode(prizeId, dto.code);
  }
}
