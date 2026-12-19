import type { ReviewItem } from '@echo-lingo/contracts';

import { pointsToPractise, reviewTable } from '../src/reports/review-table';

const item = (kind: ReviewItem['kind'], group: ReviewItem['group'], n: number): ReviewItem => ({
  itemKey: n.toString(16).padStart(16, '0'),
  kind,
  group,
  prompt: `p${n}`,
  answer: `a${n}`,
});

describe('reviewTable', () => {
  it('is all zeros for no items', () => {
    const table = reviewTable([]);
    expect(table).toEqual({ pronunciation: 0, grammar: 0, vocabulary: 0, expression: 0 });
    expect(pointsToPractise(table)).toBe(0);
  });

  it('counts mistakes by group and the points are their sum', () => {
    const table = reviewTable([
      item('mistake', 'grammar', 1),
      item('mistake', 'grammar', 2),
      item('mistake', 'vocabulary', 3),
      item('mistake', 'pronunciation', 4),
      item('mistake', 'pronunciation', 5),
      item('mistake', 'pronunciation', 6),
    ]);
    expect(table).toEqual({ pronunciation: 3, grammar: 2, vocabulary: 1, expression: 0 });
    expect(pointsToPractise(table)).toBe(6);
  });

  it('does not count new words or good phrases as things to fix', () => {
    const table = reviewTable([
      item('word', 'vocabulary', 1),
      item('phrase', 'expression', 2),
      item('mistake', 'expression', 3),
    ]);
    expect(table).toEqual({ pronunciation: 0, grammar: 0, vocabulary: 0, expression: 1 });
  });
});
