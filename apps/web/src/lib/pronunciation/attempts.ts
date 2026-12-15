/**
 * The attempts of one visit to a sound group (feature 008, US4): pure functions, no imports, so
 * `node --test` can load them. They live in memory only: leaving the page drops them.
 */
export interface AttemptRecord {
  /** 1, 2, 3 … in the order the attempts were scored. */
  number: number;
  sentenceId: string;
  overall: number;
  quality: 'ok' | 'warning';
}

/** A scored answer is worth listing; an unusable one has no score. */
export function toRecord(
  list: readonly AttemptRecord[],
  sentenceId: string,
  answer: { quality: string; overall: number | null },
): AttemptRecord | null {
  if (answer.quality === 'unusable' || answer.overall === null) return null;
  const quality = answer.quality === 'warning' ? 'warning' : 'ok';
  return { number: list.length + 1, sentenceId, overall: answer.overall, quality };
}

/** Oldest first. Trying a sentence again adds an entry and never replaces an earlier one. */
export function addAttempt(
  list: readonly AttemptRecord[],
  sentenceId: string,
  answer: { quality: string; overall: number | null },
): AttemptRecord[] {
  const record = toRecord(list, sentenceId, answer);
  return record ? [...list, record] : [...list];
}

export const emptyAttempts = (): AttemptRecord[] => [];

/** The sentence `step` places from `index`, kept inside the group (no wrapping round). */
export function stepIndex(index: number, step: number, count: number): number {
  if (count <= 0) return 0;
  return Math.min(count - 1, Math.max(0, index + step));
}
