import { Module } from '@nestjs/common';

import { HttpPronunciationClient, PronunciationClient } from './pronunciation.client';

/** Provides the `PronunciationClient` port; tests replace it with a fake. */
@Module({
  providers: [{ provide: PronunciationClient, useClass: HttpPronunciationClient }],
  exports: [PronunciationClient],
})
export class PronunciationModule {}
