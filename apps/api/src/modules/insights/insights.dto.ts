import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Matches, Max, Min } from 'class-validator';

export const PRESENCE_PLATFORMS = ['web', 'miniapp'] as const;

/** A heartbeat from an open app tab: where the person is now. No free text. */
export class PresenceBeatDto {
  @ApiProperty({ example: 'game:memory', description: 'Screen key, e.g. home, play, game:memory' })
  @Matches(/^[a-z0-9:_-]{1,40}$/)
  place!: string;

  @ApiProperty({ enum: PRESENCE_PLATFORMS })
  @IsIn(PRESENCE_PLATFORMS)
  platform!: (typeof PRESENCE_PLATFORMS)[number];
}

export class InsightsRangeDto {
  @ApiPropertyOptional({ minimum: 1, maximum: 90, default: 7 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(90)
  days?: number;
}
