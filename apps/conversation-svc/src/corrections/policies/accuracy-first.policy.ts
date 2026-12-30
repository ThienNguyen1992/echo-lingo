import { MAX_CARDS_ACCURACY_FIRST, MAX_DOUBTS_ACCURACY_FIRST } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import type { CorrectionPolicy, PolicyDecision, PolicyInput } from './correction-policy';

/**
 * Accuracy First: a card for every mistake of the message, up to three. When there are more, the
 * three most serious are kept (a mistake that changes the meaning before one that does not; among
 * equals the earlier one in the message), and they are shown in the order they appear in the
 * sentence. The rest are saved and counted in `hiddenCount` for the "còn N lỗi đã lưu" line
 * (spec FR-014). The input only holds text mistakes (grammar, wording) or a pronunciation mistake
 * of a turn that has a score, so nothing is invented here.
 */
@Injectable()
export class AccuracyFirstPolicy implements CorrectionPolicy {
  readonly mode = 'accuracy_first' as const;
  readonly maxDoubts = MAX_DOUBTS_ACCURACY_FIRST;

  decide({ mistakes }: PolicyInput): PolicyDecision {
    const shown = mistakes
      .map((mistake, position) => ({ position, serious: mistake.changesMeaning }))
      .sort((a, b) => Number(b.serious) - Number(a.serious) || a.position - b.position)
      .slice(0, MAX_CARDS_ACCURACY_FIRST)
      .map((item) => item.position)
      .sort((a, b) => a - b);
    return { shown, hiddenCount: mistakes.length - shown.length };
  }
}
