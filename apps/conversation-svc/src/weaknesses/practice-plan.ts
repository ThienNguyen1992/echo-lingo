import { WEAKNESS_LIMITS, WEAKNESS_NAMES_VI, WeaknessKey } from '@echo-lingo/contracts';
import type { PronunciationPracticeItem, Weakness } from '@echo-lingo/contracts';

import type { WeaknessEvidence } from '../topics/topic-generator';

// Feature 014 (US2): pure functions that turn the weakness list into what one session practises.
// They read `weaknesses` only, so an improved weak point is never offered (FR-008).

const CATEGORY_PREFIX = 'cat:';
const PRONUNCIATION_PREFIX = 'pron:';

/** The bare closed name of a list key: `cat:tense` → `tense`, `pron:think` → `pronunciation`. */
function bareKey({ key }: Weakness): WeaknessKey {
  return key.startsWith(PRONUNCIATION_PREFIX)
    ? 'pronunciation'
    : WeaknessKey.parse(key.slice(CATEGORY_PREFIX.length));
}

/** The top 1-2 different weak points of the list, in its order (FR-013); `[]` for an empty list. */
export function focusKeys(weaknesses: readonly Weakness[]): WeaknessKey[] {
  return [...new Set(weaknesses.map(bareKey))].slice(0, WEAKNESS_LIMITS.maxFocusKeys);
}

/** At most 2 stored corrections for each weak point in focus, for the generator (research R5). */
export function evidenceFor(
  focus: readonly WeaknessKey[],
  weaknesses: readonly Weakness[],
): WeaknessEvidence[] {
  return focus.flatMap((key) =>
    weaknesses
      .filter((weakness) => bareKey(weakness) === key)
      .flatMap((weakness) => weakness.examples)
      .slice(0, WEAKNESS_LIMITS.maxExamples)
      .map(({ said, corrected }) => ({ key, said, corrected })),
  );
}

/** One stored sentence per weak word that the sentence practice of feature 008 can open (R8). */
export function pronunciationItems(weaknesses: readonly Weakness[]): PronunciationPracticeItem[] {
  const { min, max } = WEAKNESS_LIMITS.pronunciationText;
  return weaknesses
    .filter(({ key }) => key.startsWith(PRONUNCIATION_PREFIX))
    .flatMap(({ key, examples }) => {
      const text = examples
        .map(({ said }) => said.trim())
        .find((said) => said.length >= min && said.length <= max);
      return text ? [{ text, word: key.slice(PRONUNCIATION_PREFIX.length) }] : [];
    })
    .slice(0, WEAKNESS_LIMITS.maxPronunciation);
}

/** What "My topics" shows as the request: fixed names, never a learner sentence (research R5). */
export function requestLine(focus: readonly WeaknessKey[]): string {
  const names = focus.map((key) => WEAKNESS_NAMES_VI[key].toLocaleLowerCase('vi'));
  return `Luyện điểm yếu: ${names.join(', ')}`;
}
