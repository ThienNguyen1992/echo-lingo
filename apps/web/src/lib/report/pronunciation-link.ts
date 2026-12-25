import { CUSTOM_SENTENCE_MAX_LENGTH } from '@echo-lingo/contracts';

/** Maximum characters forwarded in `/pronunciation?text=…`: a longer sentence cannot be scored (FB-24). */
export const MAX_PRACTICE_TEXT_LENGTH = CUSTOM_SENTENCE_MAX_LENGTH;

function normalizeSentence(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

/**
 * Builds `/pronunciation?text=…` with a length-bounded, URL-escaped sentence, or null when empty.
 */
export function buildPronunciationPracticeUrl(sentence: string): string | null {
  const clean = normalizeSentence(sentence);
  if (!clean) return null;
  const bounded =
    clean.length > MAX_PRACTICE_TEXT_LENGTH
      ? clean.slice(0, MAX_PRACTICE_TEXT_LENGTH).trim()
      : clean;
  if (!bounded) return null;
  const params = new URLSearchParams({ text: bounded });
  return `/pronunciation?${params.toString()}`;
}

/**
 * Extracts and validates `?text=` from `/pronunciation` query params; drops empty or over-long values.
 */
export function parsePracticeSentenceParam(
  raw: string | string[] | null | undefined,
): string | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== 'string') return null;
  const clean = normalizeSentence(value);
  if (!clean || clean.length > MAX_PRACTICE_TEXT_LENGTH) return null;
  return clean;
}
