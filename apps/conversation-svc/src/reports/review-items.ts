import { createHash } from 'node:crypto';

import { REPORT_LIMITS } from '@echo-lingo/contracts';
import type {
  GoodPhrase,
  ReportCorrection,
  ReportWord,
  ReviewGroup,
  ReviewItem,
  ReviewKind,
} from '@echo-lingo/contracts';

import { normaliseText } from '../corrections/analysis-schema';

/**
 * The same item gets the same key on every run (data-model.md ReviewItem.itemKey): the first 16 hex
 * characters of SHA-256 over `kind:` and the normalised text, so feature 011 can skip what it holds.
 */
export function itemKey(kind: ReviewKind, text: string): string {
  return createHash('sha256')
    .update(`${kind}:${normaliseText(text)}`)
    .digest('hex')
    .slice(0, 16);
}

/**
 * Where a mistake goes in the "to review" table (research R2, clarification 2): grammar rules,
 * wrong word choice or word pairs, or a sentence that is right but sounds unnatural. Each mistake
 * falls in exactly one group.
 */
export function groupOf(correction: Pick<ReportCorrection, 'type' | 'category'>): ReviewGroup {
  if (correction.type === 'pronunciation') return 'pronunciation';
  if (correction.type === 'grammar') return 'grammar';
  return correction.category === 'word_choice' || correction.category === 'collocation'
    ? 'vocabulary'
    : 'expression';
}

/** The review item of a word; the same word saved twice is one card. */
export function wordItem(word: ReportWord): ReviewItem {
  return {
    itemKey: itemKey('word', word.phrase),
    kind: 'word',
    group: 'vocabulary',
    prompt: word.phrase,
    answer: word.meaningVi,
    example: word.example,
  };
}

/**
 * The things worth reviewing, in the stable form of feature 011: every mistake, every new word and
 * every good phrase, once each, at most `maxReviewItems`. Mistakes come first so a long report
 * never pushes them out.
 */
export function buildReviewItems(input: {
  corrections: readonly ReportCorrection[];
  vocabulary: readonly ReportWord[];
  goodPhrases: readonly GoodPhrase[];
}): ReviewItem[] {
  const items = new Map<string, ReviewItem>();
  const add = (item: ReviewItem) => {
    if (items.size < REPORT_LIMITS.maxReviewItems && !items.has(item.itemKey)) {
      items.set(item.itemKey, item);
    }
  };

  for (const c of input.corrections) {
    add({
      itemKey: itemKey('mistake', c.original),
      kind: 'mistake',
      group: groupOf(c),
      prompt: c.original,
      answer: c.corrected,
    });
  }
  for (const w of input.vocabulary) add(wordItem(w));
  for (const p of input.goodPhrases) {
    add({
      itemKey: itemKey('phrase', p.phrase),
      kind: 'phrase',
      group: 'expression',
      prompt: p.phrase,
      answer: p.meaningVi,
    });
  }
  return [...items.values()];
}
