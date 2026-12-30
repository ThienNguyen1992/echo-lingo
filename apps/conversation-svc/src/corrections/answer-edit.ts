import type { ChatTurn } from '../llm/llm-provider';

import { normaliseText } from './analysis-schema';
import type { SentenceEdit } from './sentence-edits';

const HELPERS = new Set(
  (
    'will would am is are was were be been being going to do does did have has had not ' +
    "don't doesn't didn't isn't aren't wasn't weren't won't"
  ).split(' '),
);
const PERSONS = new Set('he she it they him her them his its their'.split(' '));
/** The verbs whose past starts with another letter. */
const BASES = new Map([
  ['went', 'go'],
  ['ate', 'eat'],
]);

const wordsOf = (text: string) =>
  text.replaceAll('’', "'").split(/\s+/).map(normaliseText).filter(Boolean);
const isPerson = (word: string) => PERSONS.has(word);

/**
 * True when the new words are the same verb in another form ("go" → "went", "found" → "will find") or another
 * person ("he" → "she"): only that can be wrong because of the question. A model asked about the question also
 * likes to replace whole words with those of the question.
 * shortcut: "the same verb" is "the same first letter"; use a list of verb forms when that lets a wrong word through.
 */
export function fitsQuestionOnly({ wrong, right }: SentenceEdit): boolean {
  const [said, better] = [wordsOf(wrong.words), wordsOf(right.words)];
  if (said.every((word) => better.includes(word))) return false; // only more words, nothing was wrong
  const isMain = (word: string) => !HELPERS.has(word);
  const [a, b] = [said.filter(isMain), better.filter(isMain)];
  return a.length === b.length && a.every((word, i) => sameWord(word, b[i] ?? ''));
}

const sameWord = (a: string, b: string) =>
  isPerson(a) || isPerson(b)
    ? isPerson(a) && isPerson(b)
    : (BASES.get(a) ?? a)[0] === (BASES.get(b) ?? b)[0];

/** The edit is about he, she, it or they, not about a verb. */
export const changesPerson = ({ right }: SentenceEdit) => wordsOf(right.words).some(isPerson);

/** The last question of the partner's message just before, or undefined: then there is nothing to answer. */
export function questionBefore(history: readonly ChatTurn[]): string | undefined {
  const last = history.at(-1);
  return last?.role === 'partner'
    ? last.text
        .match(/[^.!?\n]+\?/g)
        ?.at(-1)
        ?.trim()
    : undefined;
}
