/**
 * What Accuracy First says about the pronunciation of a message the learner just spoke. No imports from
 * the app, so `node --test` can load it. The sentence scored is what the recogniser heard, so only a
 * clear recording of that sentence counts, and only words the engine is sure about are named.
 */

/** As many as the correction cards of one message. */
const MAX_WORDS = 3;

/** The part of the service answer this reads (see `CustomAssessmentResult` in the contracts). */
export interface SpokenResult {
  quality: string;
  matchesSentence: boolean;
  words: readonly {
    index: number;
    text: string;
    rating: string;
    score: number;
    expected: string;
    phones: readonly { expected: string; status: string }[];
  }[];
  hints: readonly { wordIndexes: readonly number[]; messageVi: string }[];
}

export interface UnclearWord {
  index: number;
  text: string;
  ipa: string;
  /** How to say it, in Vietnamese; null when no rule explains this word. */
  tip: string | null;
}

/** The scorer often misses these soft last sounds although they were said ("has", "shoes"). */
const SOFT_LAST_SOUNDS = new Set(['z', 'ð', 'v']);

/** The same rule as the session report (`unclear-words.ts` in conversation-svc): keep them in step. */
function onlySoftEndMissing(phones: SpokenResult['words'][number]['phones']): boolean {
  const problems = phones.filter((phone) => phone.status !== 'ok');
  const last = phones.at(-1);
  return (
    problems.length === 1 &&
    problems[0] === last &&
    last?.status === 'missing' &&
    SOFT_LAST_SOUNDS.has(last.expected)
  );
}

/** The least clear words in sentence order, empty when all are fine; null = nothing can be said. */
export function unclearWords(result: SpokenResult): UnclearWord[] | null {
  if (result.quality !== 'ok' || !result.matchesSentence) return null;
  return result.words
    .filter((word) => word.rating === 'wrong' && !onlySoftEndMissing(word.phones))
    .sort((a, b) => a.score - b.score)
    .slice(0, MAX_WORDS)
    .sort((a, b) => a.index - b.index)
    .map(({ index, text, expected }) => ({
      index,
      text,
      ipa: expected,
      tip: result.hints.find((hint) => hint.wordIndexes.includes(index))?.messageVi ?? null,
    }));
}
