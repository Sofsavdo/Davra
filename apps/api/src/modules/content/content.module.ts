import { Module } from '@nestjs/common';
import { ContentSyncService } from './content-sync.service';

@Module({ providers: [ContentSyncService], exports: [ContentSyncService] })
export class ContentModule {}
