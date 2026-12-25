import { scoreLabel, unusableAdvice, WARNING_NOTE } from '../pronunciation/labels.ts';

/**
 * T056 (feature 012, FR-023, FR-024): what the learner is told after saying the corrected sentence
 * again. No imports from the app, so `node --test` can load it. A score is only shown for the
 * sentence that was asked for: a different sentence never gets one.
 */

/** The part of the service answer this reads (see `CustomAssessmentResult` in the contracts). */
export interface SayAgainResult {
  quality: 'ok' | 'warning' | 'unusable';
  reasons: readonly string[];
  overall: number | null;
  matchesSentence: boolean;
}

export type SayAgainOutcome =
  | { kind: 'confirmed'; overall: number; label: string; tone: string; note: string | null }
  | { kind: 'different'; message: string }
  | { kind: 'unusable'; message: string };

export const DIFFERENT_SENTENCE =
  'Có vẻ bạn nói một câu khác với câu đúng. Hãy nói lại đúng câu bên trên, hoặc đóng lại nếu bạn muốn bỏ qua.';

/** Confirmed (with the score), a different sentence (no score), or a recording to redo. */
export function sayAgainOutcome(result: SayAgainResult): SayAgainOutcome {
  if (result.quality === 'unusable' || result.overall === null) {
    return { kind: 'unusable', message: unusableAdvice(result.reasons) };
  }
  if (!result.matchesSentence) return { kind: 'different', message: DIFFERENT_SENTENCE };
  const { label, tone } = scoreLabel(result.overall);
  const note = result.quality === 'warning' ? WARNING_NOTE : null;
  return { kind: 'confirmed', overall: result.overall, label, tone, note };
}
