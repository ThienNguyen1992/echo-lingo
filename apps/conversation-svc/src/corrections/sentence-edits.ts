import { hasVietnameseLetters } from '../common/vietnamese';

import { normaliseText } from './analysis-schema';

/** One place where a rewritten message differs, as words `from` (included) to `to` (not) of the message. */
export interface SentenceEdit {
  from: number;
  to: number;
  /** The learner's words, never empty, and the rewritten message with these words left in it. */
  wrong: { words: string; sentence: string };
  /** The words that replace them, and the rewritten message. The two sentences differ in this place only. */
  right: { words: string; sentence: string };
  /** The message with only this place changed. */
  corrected: string;
}

interface Span {
  from: number;
  to: number;
  /** Where the new words start in the rewritten message. */
  start: number;
  added: string[];
}

/** "Da Lat" → "Dalat", "OK" → "ok": the same letters, so nothing a listener would hear. */
const letters = (words: readonly string[]) =>
  words
    .join('')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');

/** What was changed between the learner's message and its rewritten form, place by place. */
export function sentenceEdits(message: string, rewritten: string): SentenceEdit[] {
  const [, said = '', end = ''] = /^(.*?)([.!?]*)$/s.exec(message.trim()) ?? [];
  const before = said.split(/\s+/);
  const after = rewritten
    .trim()
    .replace(/[.!?]+$/, '')
    .split(/\s+/);
  return joinNear(joinMoved(changedSpans(before, after), before, after), after)
    .filter((span) => letters(before.slice(span.from, span.to)) !== letters(span.added))
    .filter(({ from, to }) => !hasVietnameseLetters(before.slice(from, to).join(' ')))
    .map((span) => toEdit(before, after, span, end));
}

/** The changed places: what lies between the words that both sentences share. */
function changedSpans(before: string[], after: string[]): Span[] {
  const spans: Span[] = [];
  let [from, start] = [0, 0];
  for (const [i, j] of [...sharedWords(before, after), [before.length, after.length] as const]) {
    if (i > from || j > start) spans.push({ from, to: i, start, added: after.slice(start, j) });
    [from, start] = [i + 1, j + 1];
  }
  return spans;
}

/** Places of the longest common subsequence; case and punctuation at the ends do not count. */
function sharedWords(before: string[], after: string[]): (readonly [number, number])[] {
  const [a, b] = [before.map(normaliseText), after.map(normaliseText)];
  const longest = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0),
  );
  const at = (i: number, j: number) => longest[i]?.[j] ?? 0;
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      (longest[i] as number[])[j] =
        a[i] === b[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
    }
  }
  const shared: (readonly [number, number])[] = [];
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i] === b[j]) shared.push([i++, j++]);
    else if (at(i + 1, j) >= at(i, j + 1)) i += 1;
    else j += 1;
  }
  return shared;
}

/** "am learning English since" → "have been learning English for" is one mistake: half of it is still wrong. */
const NEAR_WORDS = 2;

/** Joins the changes that have at most `NEAR_WORDS` words between them. */
function joinNear(spans: Span[], after: string[]): Span[] {
  const joined: Span[] = [];
  for (const span of spans) {
    const last = joined.at(-1);
    if (last && span.from - last.to <= NEAR_WORDS) {
      last.to = span.to;
      last.added = after.slice(last.start, span.start + span.added.length);
    } else joined.push({ ...span });
  }
  return joined;
}

/** A word taken out in one place and put in at another was moved: half of a move is no correction. */
function joinMoved(spans: Span[], before: string[], after: string[]): Span[] {
  const [first, last] = [spans[0], spans.at(-1)];
  const added = new Set(spans.flatMap((span) => span.added.map(normaliseText)));
  const taken = spans.flatMap((span) => before.slice(span.from, span.to));
  if (!first || !last || !taken.some((word) => added.has(normaliseText(word)))) return spans;
  const words = after.slice(first.start, last.start + last.added.length);
  return [{ from: first.from, to: last.to, start: first.start, added: words }];
}

function toEdit(before: string[], after: string[], span: Span, end: string): SentenceEdit {
  const { added } = span;
  let { from, to, start } = span;
  let stop = start + added.length;
  const said = before.slice(from, to);
  const sentence = (...parts: string[][]) => parts.flat().join(' ') + end;
  const corrected = sentence(before.slice(0, from), added, before.slice(to));
  const undone = sentence(after.slice(0, start), said, after.slice(stop));
  // A missing word has no wrong part, and "a" alone says little: show a neighbour with it.
  if (from === to || added.length === 0) {
    if (to < before.length) [to, stop] = [to + 1, stop + 1];
    else if (from > 0) [from, start] = [from - 1, start - 1];
  }
  return {
    from,
    to,
    wrong: { words: before.slice(from, to).join(' '), sentence: undone },
    right: { words: after.slice(start, stop).join(' '), sentence: sentence(after) },
    corrected,
  };
}
