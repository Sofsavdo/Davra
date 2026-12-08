import { Controller, Get, NotFoundException, Param, ParseUUIDPipe, Redirect } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { BroadcastEngineService } from './broadcast-engine.service';

/** Counts a click on a broadcast button, then sends the person to the sponsor's link (TZ 5.2 report). */
@ApiExcludeController()
@Controller('r')
export class BroadcastRedirectController {
  constructor(private readonly engine: BroadcastEngineService) {}

  @Get(':id')
  @Redirect()
  async go(@Param('id', ParseUUIDPipe) id: string) {
    const url = await this.engine.click(id);
    if (!url) throw new NotFoundException();
    return { url, statusCode: 302 };
  }
}
