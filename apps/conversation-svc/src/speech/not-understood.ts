import type { SttResult } from '@echo-lingo/contracts';

/**
 * The rule of research R5 (FR-009): a recording is understood only when it has words and the
 * recogniser is at least `minConfidence` sure of them. Exactly at the threshold is understood.
 */
export function isUnderstood(stt: Pick<SttResult, 'text' | 'confidence'>, minConfidence: number) {
  return stt.text.trim().length > 0 && stt.confidence >= minConfidence;
}
