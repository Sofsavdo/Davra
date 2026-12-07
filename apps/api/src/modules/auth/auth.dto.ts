import { AGE_GROUPS, LOCALES, REGION_CODES } from '@davra/shared';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  Equals,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { MeDto } from '../users/users.dto';

/** Every auth call names the client device (a UUID the client keeps in storage). */
class DeviceBound {
  @ApiProperty({ format: 'uuid', description: 'Client-generated device id kept in local storage' })
  @IsUUID()
  deviceId!: string;
}

export class GuestAuthDto extends DeviceBound {
  @ApiPropertyOptional({ description: 'Required when creating a new guest profile', maxLength: 32 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  name?: string;

  @ApiPropertyOptional({ description: 'Existing guest token (localStorage backup of the cookie)' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  guestToken?: string;

  @ApiPropertyOptional({
    description: 'Must be true when creating a profile (terms + privacy, TZ 10.1)',
  })
  @IsOptional()
  @Equals(true)
  acceptTerms?: boolean;

  @ApiPropertyOptional({
    description: 'Separate, optional consent to promotional messages (TZ 10.1)',
  })
  @IsOptional()
  @IsBoolean()
  adsConsent?: boolean;

  @ApiPropertyOptional({ enum: LOCALES })
  @IsOptional()
  @IsIn(LOCALES)
  lang?: string;

  @ApiPropertyOptional({ enum: REGION_CODES })
  @IsOptional()
  @IsIn(REGION_CODES)
  regionCode?: string;

  @ApiPropertyOptional({ enum: AGE_GROUPS })
  @IsOptional()
  @IsIn(AGE_GROUPS)
  ageGroup?: string;

  @ApiPropertyOptional({ description: 'Who shared the link: public id of the user (10 chars)' })
  @IsOptional()
  @Matches(/^[0-9A-Za-z]{10}$/)
  ref?: string;

  @ApiPropertyOptional({ description: 'Traffic source: telegram, instagram, group, channel, ...' })
  @IsOptional()
  @Matches(/^[a-z_]{1,32}$/)
  src?: string;
}

export class TelegramAuthDto extends DeviceBound {
  @ApiProperty({ description: 'Raw Telegram.WebApp.initData string' })
  @IsString()
  @MaxLength(4096)
  initData!: string;

  @ApiPropertyOptional({ description: 'Guest token of this device, to merge the guest profile' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  guestToken?: string;
}

export class LoginWidgetDto {
  @ApiProperty() @IsInt() id!: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(128) first_name?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(128) last_name?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) username?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(512) photo_url?: string;
  @ApiProperty() @IsInt() auth_date!: number;
  @ApiProperty() @IsString() @Matches(/^[0-9a-f]{64}$/) hash!: string;
}

/** Exactly one of initData, widget or linkToken is used, in that order. */
export class TelegramLinkDto extends DeviceBound {
  @ApiPropertyOptional({ description: 'Mini App initData' })
  @IsOptional()
  @IsString()
  @MaxLength(4096)
  initData?: string;

  @ApiPropertyOptional({ type: LoginWidgetDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => LoginWidgetDto)
  widget?: LoginWidgetDto;

  @ApiPropertyOptional({
    description: 'Token from /auth/telegram-link/start, after the bot confirmed it',
  })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  linkToken?: string;
}

export class RecoverDto extends DeviceBound {
  @ApiProperty({ example: 'K7M2QX' })
  @IsString()
  @MaxLength(16)
  code!: string;
}

export class RefreshDto extends DeviceBound {
  @ApiPropertyOptional({ description: 'Refresh token; the httpOnly cookie is used when omitted' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  refreshToken?: string;
}

export class AuthResponseDto {
  @ApiProperty({ type: MeDto }) user!: MeDto;
  @ApiProperty() accessToken!: string;
  @ApiProperty({ description: 'Seconds' }) accessTokenExpiresIn!: number;
  @ApiProperty() refreshToken!: string;
  @ApiPropertyOptional({ description: 'Only when a new guest profile or token is created' })
  guestToken?: string;
  @ApiPropertyOptional({ description: 'Only when created or rotated; shown to the user once' })
  recoveryCode?: string;
}

export class LinkStartResponseDto {
  @ApiProperty({ description: 'Open this t.me deep link; the bot confirms the link' }) url!: string;
  @ApiProperty({ description: 'Send back to /auth/telegram-link once confirmed' })
  linkToken!: string;
  @ApiProperty() expiresAt!: string;
}
