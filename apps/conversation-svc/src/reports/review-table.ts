import type { ReviewItem, ReviewTable } from '@echo-lingo/contracts';

/**
 * The teacher's "to review" table, counted from the review items and never by the model, so the
 * table cannot disagree with the list under it (research R2). Only mistakes count: new words and
 * good phrases are things to keep, not things to fix, and are counted as "new words" on their own.
 */
export function reviewTable(items: readonly ReviewItem[]): ReviewTable {
  const table: ReviewTable = { pronunciation: 0, grammar: 0, vocabulary: 0, expression: 0 };
  for (const item of items) {
    if (item.kind === 'mistake') table[item.group] += 1;
  }
  return table;
}

/** "Points to practise" is the sum of the four groups. */
export function pointsToPractise(table: ReviewTable): number {
  return table.pronunciation + table.grammar + table.vocabulary + table.expression;
}
