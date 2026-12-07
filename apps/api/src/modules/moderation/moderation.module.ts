import { Global, Module } from '@nestjs/common';
import { ContentClassifier, StubContentClassifier } from './content-classifier';
import { ModerationService } from './moderation.service';
import { WordFilterService } from './word-filter.service';

@Global()
@Module({
  providers: [
    ModerationService,
    WordFilterService,
    { provide: ContentClassifier, useClass: StubContentClassifier },
  ],
  exports: [ModerationService, WordFilterService, ContentClassifier],
})
export class ModerationModule {}
