import { Module } from '@nestjs/common';

import { GrammarChecker, HttpGrammarChecker } from './grammar-checker';
import { MistakeAnalyser } from './mistake-analyser';
import { AccuracyFirstPolicy } from './policies/accuracy-first.policy';
import { BalancedPolicy } from './policies/balanced.policy';
import { CORRECTION_POLICIES } from './policies/correction-policy';
import type { CorrectionPolicy } from './policies/correction-policy';
import { FluencyFirstPolicy } from './policies/fluency-first.policy';
import { PolicyRegistry } from './policies/policy-registry';

/** The policies of the correction modes; every mode has its policy. */
const POLICIES = [FluencyFirstPolicy, BalancedPolicy, AccuracyFirstPolicy];

/** Feature 012: finding the mistakes of a learner message and deciding which get a card. */
@Module({
  providers: [
    { provide: GrammarChecker, useClass: HttpGrammarChecker },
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
