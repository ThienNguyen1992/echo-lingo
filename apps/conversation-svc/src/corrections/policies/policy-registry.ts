import type { CorrectionMode } from '@echo-lingo/contracts';
import { Inject, Injectable } from '@nestjs/common';

import { CORRECTION_POLICIES } from './correction-policy';
import type { CorrectionPolicy } from './correction-policy';

/** Finds the policy of a mode (Registry over the Strategy classes, no `switch`). */
@Injectable()
export class PolicyRegistry {
  private readonly byMode: ReadonlyMap<CorrectionMode, CorrectionPolicy>;

  constructor(@Inject(CORRECTION_POLICIES) policies: readonly CorrectionPolicy[]) {
    this.byMode = new Map(policies.map((policy) => [policy.mode, policy]));
  }

  /** The policy of `mode`; undefined when that mode has none (the turn then has no correction). */
  find(mode: CorrectionMode | undefined): CorrectionPolicy | undefined {
    return mode === undefined ? undefined : this.byMode.get(mode);
  }
}
