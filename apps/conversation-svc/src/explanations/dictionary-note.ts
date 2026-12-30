import { dictionaryEntries } from '../dictionary/en-vi-dictionary';
import type { PromptBundle } from '../prompts/prompt-bundle';

const MAX_ENTRIES = 6;
/** The English word in 'Từ "awkward" nghĩa là gì?' or "borrow là gì vậy?". */
const ASKED = [
  /["“]([a-z][a-z' -]*)["”]/i,
  /(?<!\p{L})([a-z][a-z'-]*) (?:có )?(?:nghĩa )?là (?:gì|sao)(?!\p{L})/iu,
];

/**
 * For a learner who asks in Vietnamese what an English word means: what the dictionary says, so that the reply
 * can begin with a right Vietnamese meaning. Undefined for any other message, and for "tiếng Anh là gì?".
 */
export function dictionaryNote(bundle: PromptBundle, learner: string): string | undefined {
  const word = ASKED.map((pattern) => pattern.exec(learner)?.[1]).find(Boolean) ?? '';
  const entries = word.toLowerCase() === 'anh' ? [] : dictionaryEntries(word);
  if (entries.length === 0) return undefined;
  return bundle
    .part('dictionary-note')
    .replaceAll('{{word}}', () => word)
    .replace('{{entries}}', () => entries.slice(0, MAX_ENTRIES).join(' | '))
    .replace(/\s+/g, ' ')
    .trim();
}
