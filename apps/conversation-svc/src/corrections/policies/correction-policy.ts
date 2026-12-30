import type { CorrectionMode, MistakeCategory } from '@echo-lingo/contracts';

import type { AnalysedMistake } from '../analysis-schema';

/** What a mode's policy looks at for one learner message (feature 012, research R4). */
export interface PolicyInput {
  /** The mistakes of the message, in the order they appear in it (at most 5). */
  mistakes: readonly AnalysedMistake[];
  /**
   * How many not dismissed mistakes of each category the session had before this message: what
   * "the same kind of mistake again" counts.
   */
  earlier: ReadonlyMap<MistakeCategory, number>;
}

/** Which mistakes get a card; every mistake is saved either way (FR-019). */
export interface PolicyDecision {
  /** Positions in `PolicyInput.mistakes` that are shown as cards, in the order to show them. */
  shown: number[];
  /** Mistakes that deserved a card but were left out by the per-message limit. */
  hiddenCount: number;
}

/**
 * Strategy (https://refactoring.guru/design-patterns/strategy): one class per correction mode
 * decides which mistakes of a message are shown. The turn never switches on the mode; it asks the
 * `PolicyRegistry` for the learner's policy.
 */
export interface CorrectionPolicy {
  readonly mode: CorrectionMode;
  /** How many uncertain places of a message the learner is asked to look at again. */
  readonly maxDoubts: number;
  decide(input: PolicyInput): PolicyDecision;
}

/** DI token for the list of policies (one per mode). */
export const CORRECTION_POLICIES = Symbol('CORRECTION_POLICIES');
