import { LOCALES } from '@davra/shared';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { type CampaignFormat } from '../../generated/prisma/client';

export const FORMATS = [
  'channel_gate',
  'broadcast',
  'sponsor_unlock',
  'ad_slot',
  'branded_test',
  'branded_skin',
  'result_card',
  'region_sponsorship',
  'prize_campaign',
  'web_network',
] as const satisfies readonly CampaignFormat[];

export class SponsorProfileDto {
  @IsString() @MinLength(2) @MaxLength(120) name!: string;
  @IsOptional() @IsUrl({ require_protocol: true }) @MaxLength(512) logoUrl?: string;
  @IsOptional() @IsUrl({ require_protocol: true }) @MaxLength(256) website?: string;
  @IsOptional() @IsString() @MaxLength(64) telegram?: string;
  @IsOptional() @IsString() @MaxLength(64) instagram?: string;
  @IsString() @MinLength(2) @MaxLength(120) contactName!: string;
  @IsString() @Matches(/^\+?[0-9 ()-]{7,32}$/) phone!: string;
  @IsEmail() @MaxLength(254) email!: string;
  @IsOptional() @IsString() @MaxLength(200) legalName?: string;
  @IsOptional() @IsString() @MaxLength(32) taxId?: string;
  @IsOptional() @IsString() @MaxLength(500) bankDetails?: string;
  @IsOptional() @IsString() @MaxLength(64) category?: string;
  @IsOptional() @IsString() @MaxLength(500) paymentTerms?: string;
  @IsOptional() @IsDateString() contractUntil?: string;
}

export class AudienceDto {
  @IsOptional() @IsArray() @ArrayMaxSize(3) @IsIn(LOCALES, { each: true }) langs?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) regions?: string[];
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(4)
  @IsIn(['13_15', '16_17', '18_plus'], { each: true })
  ageGroups?: string[];
}

export class CreativeDto {
  /** Always shown with the "Advertisement" label (TZ 5.5). */
  @IsString() @MinLength(3) @MaxLength(80) title!: string;
  @IsString() @MinLength(3) @MaxLength(400) text!: string;
  /** An https link or one of the sponsor's own uploads (`/api/v1/uploads/<id>`). */
  @IsOptional()
  @Matches(/^(https?:\/\/\S+|\/api\/v1\/uploads\/[0-9a-f-]{36})$/)
  @MaxLength(512)
  imageUrl?: string;
  @IsOptional() @IsUrl({ require_protocol: true }) @MaxLength(512) linkUrl?: string;
  /** The sponsor's Instagram page, offered once to new web players (never tied to a reward). */
  @IsOptional()
  @Matches(/^https:\/\/(www\.)?instagram\.com\/[A-Za-z0-9._/-]+\/?$/)
  @MaxLength(200)
  instagramUrl?: string;
  /** Channel username for gates, e.g. `@sellzen_uz`. */
  @IsOptional() @IsString() @Matches(/^@[A-Za-z0-9_]{5,32}$/) channel?: string;
}

export class CampaignDto {
  @IsIn(FORMATS) format!: CampaignFormat;
  @IsString() @MinLength(3) @MaxLength(120) name!: string;
  @IsInt() @Min(1) @Max(2_000_000_000) quantity!: number;
  @IsDateString() startsAt!: string;
  @IsDateString() endsAt!: string;
  @ValidateNested() @Type(() => AudienceDto) audience!: AudienceDto;
  @ValidateNested() @Type(() => CreativeDto) creative!: CreativeDto;
}

export class CampaignPatchDto {
  @IsOptional() @IsString() @MinLength(3) @MaxLength(120) name?: string;
  @IsOptional() @IsInt() @Min(1) @Max(2_000_000_000) quantity?: number;
  @IsOptional() @IsDateString() startsAt?: string;
  @IsOptional() @IsDateString() endsAt?: string;
  @IsOptional() @ValidateNested() @Type(() => AudienceDto) audience?: AudienceDto;
  @IsOptional() @ValidateNested() @Type(() => CreativeDto) creative?: CreativeDto;
}
