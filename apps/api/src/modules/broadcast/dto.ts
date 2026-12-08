import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class SegmentDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(3)
  @IsIn(['uz', 'ru', 'en'], { each: true })
  langs?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @Matches(/^[A-Za-z0-9_-]{1,8}$/, { each: true })
  regionCodes?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @Matches(/^[A-Za-z0-9_+-]{1,8}$/, { each: true })
  ageGroups?: string[];

  @IsOptional() @IsIn([7, 30]) activeDays?: 7 | 30;
}

export class LocalizedContentDto {
  @IsString() @MinLength(1) @MaxLength(900) text!: string;
  @IsOptional() @IsString() @MaxLength(40) buttonText?: string;
  @IsOptional() @IsString() @MaxLength(500) buttonUrl?: string;
}

export class ContentDto {
  @ValidateNested() @Type(() => LocalizedContentDto) uz!: LocalizedContentDto;
  @IsOptional() @ValidateNested() @Type(() => LocalizedContentDto) ru?: LocalizedContentDto;
  @IsOptional() @ValidateNested() @Type(() => LocalizedContentDto) en?: LocalizedContentDto;
}

export class BroadcastDto {
  @IsString() @MinLength(1) @MaxLength(120) name!: string;
  @ValidateNested() @Type(() => ContentDto) content!: ContentDto;
  @IsOptional() @IsString() @MaxLength(500) imageUrl?: string;
  @IsOptional() @ValidateNested() @Type(() => SegmentDto) segment?: SegmentDto;
  @IsOptional() @IsBoolean() paid?: boolean;
  @IsOptional() @IsUUID() campaignId?: string;
}

export class StartDto {
  /** Omitted = start now. */
  @IsOptional() @IsDateString() scheduledAt?: string;
}
