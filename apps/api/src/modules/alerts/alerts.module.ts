import { Module } from '@nestjs/common';
import { AlertsService } from './alerts.service';
import { AttentionService } from './attention.service';

/** Services only (no controllers), so both the API and the worker process can load it. */
@Module({
  providers: [AttentionService, AlertsService],
  exports: [AttentionService, AlertsService],
})
export class AlertsModule {}
