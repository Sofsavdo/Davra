import {
  Controller,
  Get,
  Headers,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Query,
  Redirect,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, Matches } from 'class-validator';
import { type Request } from 'express';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit/rate-limit';
import { AdsService, type ServedAd } from './ads.service';

class SlotQuery {
  @IsIn(['home', 'game_start', 'game_end', 'prizes', 'author_return']) placement!: string;
  /** Random per-visit id made by the client; it only limits ads per session. */
  @IsString() @Matches(/^[A-Za-z0-9_-]{8,64}$/) session!: string;
  @IsIn(['uz', 'ru', 'en']) lang!: string;
  /** Stable anonymous device id, so the 10% control group is the same people every visit. */
  @IsOptional() @IsString() @Matches(/^[A-Za-z0-9_-]{8,64}$/) visitor?: string;
}

/** Public ad serving: guests see ads like everyone else, and nothing here needs a login (TZ 3.1). */
@ApiTags('ads')
@UseGuards(RateLimitGuard)
@Controller('ads')
export class AdsController {
  constructor(private readonly ads: AdsService) {}

  @Get('slot')
  @RateLimit({ name: 'ads.slot', limit: 120, windowSec: 600, by: 'ip' })
  @ApiOkResponse({ description: 'An ad labelled "Advertisement", or `{ ad: null }`' })
  async slot(
    @Query() q: SlotQuery,
    @Headers('x-davra-surface') surface?: string,
  ): Promise<{ ad: ServedAd | null; network: { url: string } | null }> {
    // A failure here must never break the page: no ad is the safe answer.
    const ad = await this.ads.serve(q.session, q.lang).catch(() => null);
    const network = ad
      ? null
      : await this.ads
          .network(q.visitor ?? q.session, q.placement, surface === 'miniapp' ? 'miniapp' : 'web')
          .catch(() => null);
    return { ad, network };
  }

  @Get('c/:id')
  @Redirect()
  @RateLimit({ name: 'ads.click', limit: 60, windowSec: 600, by: 'ip' })
  async click(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    const url = await this.ads.click(id, req.ip ?? 'unknown');
    if (!url) throw new NotFoundException();
    return { url, statusCode: 302 };
  }
}
