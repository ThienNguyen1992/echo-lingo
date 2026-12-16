import { Module } from '@nestjs/common';

import { MistakeAnalyser } from './mistake-analyser';
import { BalancedPolicy } from './policies/balanced.policy';
import { CORRECTION_POLICIES } from './policies/correction-policy';
import type { CorrectionPolicy } from './policies/correction-policy';
import { PolicyRegistry } from './policies/policy-registry';

/** The policies of the correction modes; later phases add Fluency First and Accuracy First. */
const POLICIES = [BalancedPolicy];

/** Feature 012: finding the mistakes of a learner message and deciding which get a card. */
@Module({
  providers: [
    MistakeAnalyser,
    ...POLICIES,
    {
      provide: CORRECTION_POLICIES,
      inject: POLICIES,
      useFactory: (...policies: CorrectionPolicy[]) => policies,
    },
    PolicyRegistry,
  ],
  exports: [MistakeAnalyser, PolicyRegistry],
})
export class CorrectionsModule {}
