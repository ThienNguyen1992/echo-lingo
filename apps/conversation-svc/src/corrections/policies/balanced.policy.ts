import { Injectable } from '@nestjs/common';

import type { AnalysedMistake } from '../analysis-schema';

import type { CorrectionPolicy, PolicyDecision, PolicyInput } from './correction-policy';

/** At most one card per learner message in Balanced mode (spec FR-014). */
export const BALANCED_MAX_CARDS = 1;

/**
 * Balanced (the default mode): a card only for an important mistake, at most one per message. A
 * mistake is important when it changes the meaning, or when the learner already made the same
 * kind of mistake earlier in the session (research R4). `other` is too broad to count as "the
 * same kind", so it never counts as repeated. The mistake that changes the meaning goes first; the
 * ones that are only repeated come after, and among equals the earlier one in the message wins.
 */
@Injectable()
export class BalancedPolicy implements CorrectionPolicy {
  readonly mode = 'balanced' as const;
  readonly maxDoubts = 0;

  decide({ mistakes, earlier }: PolicyInput): PolicyDecision {
    const important = mistakes
      .map((mistake, position) => ({ mistake, position, rank: rankOf(mistake, earlier) }))
      .filter((item) => item.rank > 0)
      .sort((a, b) => b.rank - a.rank || a.position - b.position);
    const shown = important.slice(0, BALANCED_MAX_CARDS).map((item) => item.position);
    return { shown, hiddenCount: important.length - shown.length };
  }
}

/** 2 = changes the meaning, 1 = the same kind again, 0 = not important. */
function rankOf(mistake: AnalysedMistake, earlier: PolicyInput['earlier']): 0 | 1 | 2 {
  if (mistake.changesMeaning) return 2;
  return mistake.category !== 'other' && (earlier.get(mistake.category) ?? 0) > 0 ? 1 : 0;
}
