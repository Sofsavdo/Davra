import { Module } from '@nestjs/common';
import { PrizesService } from './prizes.service';
import { SellzenConnectorService } from './sellzen-connector.service';

/** Sellzen code ordering. Light on purpose: the worker process imports it too (auto top-up of stock). */
@Module({
  providers: [PrizesService, SellzenConnectorService],
  exports: [SellzenConnectorService],
})
export class SellzenConnectorModule {}
