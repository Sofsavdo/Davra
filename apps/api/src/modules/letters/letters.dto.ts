import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const LETTER_MAX_LENGTH = 500;
export const UNLOCK_RULES = ['date', 'weekly', 'friends', 'birthday'] as const;
export const REPORT_REASONS = ['abuse', 'threat', 'sexual', 'self_harm', 'spam', 'other'] as const;

export class UpdateLetterBoxDto {
  @ApiPropertyOptional({
    enum: UNLOCK_RULES,
    deprecated: true,
    description: 'Ignored: letters open on the app-wide letter day (letters.open_every_weeks)',
  })
  @IsOptional()
  @IsIn(UNLOCK_RULES)
  unlockRule?: (typeof UNLOCK_RULES)[number];

  @ApiPropertyOptional({ deprecated: true, description: 'Ignored' })
  @IsOptional()
  @IsDateString()
  unlockAt?: string;

  @ApiPropertyOptional({ deprecated: true, description: 'Ignored' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  birthdayMonth?: number;

  @ApiPropertyOptional({ deprecated: true, description: 'Ignored' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  birthdayDay?: number;

  @ApiProperty({ description: 'Accept only signed letters' })
  @IsBoolean()
  signedOnly!: boolean;

  @ApiProperty({ description: 'Accept letters only from Telegram-verified users (Q4)' })
  @IsBoolean()
  telegramOnly!: boolean;
}

export class LetterBoxDto {
  @ApiProperty() publicId!: string;
  @ApiProperty({ enum: UNLOCK_RULES }) unlockRule!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) unlockAt!: string | null;
  @ApiPropertyOptional({ type: Number, nullable: true }) birthdayMonth!: number | null;
  @ApiPropertyOptional({ type: Number, nullable: true }) birthdayDay!: number | null;
  @ApiProperty({ description: 'Next letter day: every waiting letter opens at this moment' })
  nextOpenAt!: string;
  @ApiProperty() signedOnly!: boolean;
  @ApiProperty() telegramOnly!: boolean;
  @ApiProperty({ description: 'Under-18 owners always get the filtered mode (TZ 4.2)' })
  filteredMode!: boolean;
  @ApiProperty() letterCount!: number;
}

export class PublicLetterBoxDto {
  @ApiProperty() publicId!: string;
  @ApiProperty() ownerName!: string;
  @ApiProperty() ownerPublicId!: string;
  @ApiProperty() signedOnly!: boolean;
  @ApiProperty() telegramOnly!: boolean;
  @ApiProperty() isOwner!: boolean;
}

export class WriteLetterDto {
  @ApiProperty({ maxLength: LETTER_MAX_LENGTH })
  @IsString()
  @MaxLength(LETTER_MAX_LENGTH * 2) // the moderation filter reports `too_long` with a clear reason
  body!: string;

  @ApiProperty({ description: 'Hide the author from the recipient' })
  @IsBoolean()
  anonymous!: boolean;

  @ApiPropertyOptional({ description: 'Who shared the link (user public id)' })
  @IsOptional()
  @Matches(/^[0-9A-Za-z]{10}$/)
  ref?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^[a-z_]{1,32}$/)
  src?: string;
}

export class LetterSentDto {
  @ApiProperty() sent!: boolean;
}

export class InboxLetterDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['open', 'locked'] }) state!: string;
  @ApiProperty() anonymous!: boolean;
  @ApiProperty() createdAt!: string;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Only when open' })
  body!: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Signed letters, only when open',
  })
  authorName!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'When a time rule opens it' })
  opensAt!: string | null;
  @ApiPropertyOptional({
    type: [String],
    nullable: true,
    description: 'Locked letters: the words revealed so far, `null` for hidden ones',
  })
  words!: (string | null)[] | null;
}

export class InboxDto {
  @ApiProperty({ enum: UNLOCK_RULES }) unlockRule!: string;
  @ApiProperty({ description: 'Next letter day: every waiting letter opens at this moment' })
  nextOpenAt!: string;
  @ApiProperty() friendsPlayed!: number;
  @ApiProperty() friendsNeeded!: number;
  @ApiProperty({ type: [InboxLetterDto] }) letters!: InboxLetterDto[];
}

export class ReportDto {
  @ApiProperty({ enum: REPORT_REASONS })
  @IsIn(REPORT_REASONS)
  reason!: (typeof REPORT_REASONS)[number];
}

export class BlockDto {
  @ApiProperty({ description: 'Public id of the user to block' })
  @Matches(/^[0-9A-Za-z]{10}$/)
  publicId!: string;
}

export class BlockedUserDto {
  @ApiProperty() publicId!: string;
  @ApiProperty() displayName!: string;
}
