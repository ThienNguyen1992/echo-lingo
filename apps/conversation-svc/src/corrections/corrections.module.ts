import { Module } from '@nestjs/common';

import { MistakeAnalyser } from './mistake-analyser';

/** Feature 012: finding the mistakes of a learner message (the policies come with US1). */
@Module({
  providers: [MistakeAnalyser],
  exports: [MistakeAnalyser],
})
export class CorrectionsModule {}
