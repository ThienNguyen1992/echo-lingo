/**
 * Pure recall & matching rules for spaced-review flashcards (feature 011, research R4/R5,
 * FR-007, FR-009). Kept import-free so `node --test` loads it standalone without a bundler.
 */

export type RecallCardKind = 'mistake' | 'word' | 'phrase';
export type RecallCardGroup = 'pronunciation' | 'grammar' | 'vocabulary' | 'expression';
export type RecallRating = 1 | 2 | 3 | 4;

export interface RecallCardInput {
  kind: RecallCardKind;
  group: RecallCardGroup;
  prompt: string;
  answer: string;
  example?: string;
}

export interface RecallPromptSpec {
  /** Pronunciation cards ask for oral practice + self-rating without typing. */
  needsTyping: boolean;
  /** Primary cue shown on the front of the card. */
  frontText: string;
  /** Expected target text revealed on flip and used for matching / speech. */
  expectedText: string;
  /** English text spoken by TTS (`WordSpeaker`). */
  speechText: string;
}

export interface RecallCheckResult {
  matched: boolean;
  suggestedRating: RecallRating;
}

/** True when the learner types an answer; false for pronunciation cards (R4, FR-010). */
export function needsTyping(card: Pick<RecallCardInput, 'group'>): boolean {
  return card.group !== 'pronunciation';
}

/** Maps a stored card to front cue, expected recall target, and English speech text (R4). */
export function describeCard(card: RecallCardInput): RecallPromptSpec {
  if (card.group === 'pronunciation') {
    return {
      needsTyping: false,
      frontText: card.answer,
      expectedText: card.answer,
      speechText: card.answer,
    };
  }
  if (card.kind === 'mistake') {
    return {
      needsTyping: true,
      frontText: card.prompt,
      expectedText: card.answer,
      speechText: card.answer,
    };
  }
  return {
    needsTyping: true,
    frontText: card.answer,
    expectedText: card.prompt,
    speechText: card.prompt,
  };
}

/**
 * Normalises a typed answer (FR-009): lower case, curly quotes to straight quotes, collapse
 * spaces, and trim spaces/punctuation at the two ends without relaxing words in the middle.
 */
export function normaliseAnswer(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.,!?;:"'()-]+|[\s.,!?;:"'()-]+$/g, '');
}

/** Exact equality after `normaliseAnswer` (no fuzzy matching). */
export function answersMatch(typed: string, expected: string): boolean {
  const right = normaliseAnswer(expected);
  if (!right) return false;
  return normaliseAnswer(typed) === right;
}

/** Default rating suggestion: Good (3) when matched, Again (1) when wrong (FR-009). */
export function suggestedRating(matched: boolean): RecallRating {
  return matched ? 3 : 1;
}

/** Checks `typed` against the card's expected English answer and suggests a rating. */
export function checkRecallAnswer(card: RecallCardInput, typed: string): RecallCheckResult {
  const { expectedText } = describeCard(card);
  const matched = answersMatch(typed, expectedText);
  return { matched, suggestedRating: suggestedRating(matched) };
}
