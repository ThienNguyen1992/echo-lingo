import { limitReachedText, refusalText } from '../topics/refusal-text.ts';
import { topicErrorText } from '../topics/topic-copy.ts';

import { WEAKNESS_COPY } from './copy.ts';

/**
 * What the preview says when a practice could not start (feature 014, FR-020). The generator's
 * refusals and limits keep the wording of the topic screens; only "no weakness now" is new.
 */
export function practiceErrorText(code: string, details: Record<string, unknown> = {}): string {
  switch (code) {
    case 'NO_WEAKNESS':
      return WEAKNESS_COPY.noWeaknessNow;
    case 'TOPIC_REJECTED':
      return refusalText(typeof details.reason === 'string' ? details.reason : '');
    case 'TOPIC_LIMIT_REACHED':
      return limitReachedText(
        typeof details.retryAfterSec === 'number' ? details.retryAfterSec : 60,
      );
    case 'LLM_TIMEOUT':
      return topicErrorText('LLM_UNAVAILABLE');
    default:
      return topicErrorText(code);
  }
}
