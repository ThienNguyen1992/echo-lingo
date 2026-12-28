import { MISTAKE_LIMITS } from '@echo-lingo/contracts';
import type { CustomAssessmentResult } from '@echo-lingo/contracts';

export interface UnclearWord {
  /** Place of the word in the sentence, from 0. */
  index: number;
  word: string;
  score: number;
  explanationVi: string;
}

/**
 * The scorer often misses a soft last sound that was said: 12 of 135 words read correctly by a
 * synthetic voice were "wrong" only for it ("has", "shoes"; docs/metrics.md, feature 010).
 * shortcut: a learner who really drops it is not told here, name it again when the scorer hears it.
 */
const SOFT_LAST_SOUNDS = new Set(['z', 'ð', 'v']);

function onlySoftEndMissing({ phones }: CustomAssessmentResult['words'][number]): boolean {
  const problems = phones.filter((p) => p.status !== 'ok');
  const last = phones.at(-1);
  return (
    problems.length === 1 &&
    problems[0] === last &&
    last?.status === 'missing' &&
    SOFT_LAST_SOUNDS.has(last.expected)
  );
}

/** A capital inside the sentence marks a name ("Da Nang"): the Vietnamese way is no mistake. */
const isName = (index: number, text: string) => index > 0 && /^\p{Lu}/u.test(text);

/**
 * The words of one scored recording that were said wrongly. The sentence is what the recogniser heard,
 * so only a clear recording that matches it counts.
 */
export function unclearWords(result: CustomAssessmentResult): UnclearWord[] {
  if (result.quality !== 'ok' || !result.matchesSentence) return [];
  return result.words
    .filter((w) => w.rating === 'wrong' && !isName(w.index, w.text) && !onlySoftEndMissing(w))
    .map((w) => ({
      index: w.index,
      word: w.text.toLowerCase(),
      score: w.score,
      explanationVi: explain(result, w.index, w.expected),
    }));
}

function explain(result: CustomAssessmentResult, index: number, ipa: string): string {
  const other = result.misheard.find((m) => m.wordIndex === index);
  const hint = result.hints.find((h) => h.wordIndexes.includes(index));
  return [
    other && `Nghe gần giống "${other.heardAs}" (${other.heardAsVi}).`,
    ipa ? `Đọc đúng là /${ipa}/.` : 'Từ này đọc chưa rõ.',
    hint?.messageVi.replaceAll('*', '"'),
  ]
    .filter(Boolean)
    .join(' ')
    .slice(0, MISTAKE_LIMITS.explanationVi.max);
}
