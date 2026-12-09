import { AGE_GROUPS, HERO_GENDERS, LOCALES, REGION_CODES } from '@davra/shared';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class TelegramSummaryDto {
  @ApiPropertyOptional() username?: string;
  @ApiProperty() isPremium!: boolean;
}

/** The signed-in user's own profile (TZ 3.4). Never contains other users' data. */
export class MeDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ description: 'Short id used as `ref` in share links' }) publicId!: string;
  @ApiProperty() displayName!: string;
  @ApiPropertyOptional() avatarUrl?: string;
  @ApiProperty({ enum: LOCALES }) lang!: string;
  @ApiPropertyOptional({ enum: REGION_CODES }) regionCode?: string;
  @ApiPropertyOptional({ enum: AGE_GROUPS }) ageGroup?: string;
  @ApiPropertyOptional({ enum: HERO_GENDERS }) heroGender?: string;
  @ApiProperty() status!: string;
  @ApiProperty() isTelegramVerified!: boolean;
  @ApiPropertyOptional({ type: TelegramSummaryDto }) telegram?: TelegramSummaryDto;
  @ApiProperty() createdAt!: string;
}

export class UpdateMeDto {
  @ApiPropertyOptional({ maxLength: 32 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  displayName?: string;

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

  @ApiPropertyOptional({ enum: HERO_GENDERS })
  @IsOptional()
  @IsIn(HERO_GENDERS)
  heroGender?: string;
}

export const CONSENT_KINDS = ['terms', 'privacy', 'ads'] as const;

export class ConsentDto {
  @ApiProperty({ enum: CONSENT_KINDS })
  @IsIn(CONSENT_KINDS)
  kind!: (typeof CONSENT_KINDS)[number];

  @ApiProperty()
  @IsBoolean()
  granted!: boolean;
}

export class RecoveryCodeDto {
  @ApiProperty({
    description: 'New 6-character recovery code. Shown once; the old code stops working.',
  })
  recoveryCode!: string;
}
