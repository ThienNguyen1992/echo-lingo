import type { ReportCorrection } from '@echo-lingo/contracts';

import { buildReviewItems, groupOf, itemKey } from '../src/reports/review-items';

const mistake = (over: Partial<ReportCorrection> = {}): ReportCorrection => ({
  original: 'I very like it',
  corrected: 'I really like it',
  explanationVi: 'Dùng really.',
  type: 'wording',
  category: 'other',
  ...over,
});

describe('itemKey', () => {
  it('is 16 hex characters and the same on every run', () => {
    const key = itemKey('mistake', 'I very like it');
    expect(key).toMatch(/^[0-9a-f]{16}$/);
    expect(itemKey('mistake', 'I very like it')).toBe(key);
  });

  it('ignores case, spacing and end punctuation, but not the kind', () => {
    expect(itemKey('mistake', '  I VERY like   it. ')).toBe(itemKey('mistake', 'I very like it'));
    expect(itemKey('word', 'pick up')).not.toBe(itemKey('phrase', 'pick up'));
  });
});

describe('groupOf', () => {
  it.each([
    [{ type: 'pronunciation', category: 'other' }, 'pronunciation'],
    [{ type: 'grammar', category: 'tense' }, 'grammar'],
    [{ type: 'grammar', category: 'other' }, 'grammar'],
    [{ type: 'wording', category: 'word_choice' }, 'vocabulary'],
    [{ type: 'wording', category: 'collocation' }, 'vocabulary'],
    [{ type: 'wording', category: 'other' }, 'expression'],
    [{ type: 'wording', category: 'preposition' }, 'expression'],
  ] as const)('puts %j in %s', (input, group) => {
    expect(groupOf(input)).toBe(group);
  });
});

describe('buildReviewItems', () => {
  it('makes one item per mistake, word and good phrase', () => {
    const items = buildReviewItems({
      corrections: [mistake()],
      vocabulary: [{ phrase: 'pick up', meaningVi: 'lấy', example: 'Pick up milk.' }],
      goodPhrases: [{ phrase: 'no worries', meaningVi: 'đừng lo' }],
    });
    expect(items.map((i) => [i.kind, i.group])).toEqual([
      ['mistake', 'expression'],
      ['word', 'vocabulary'],
      ['phrase', 'expression'],
    ]);
    expect(items[0]).toMatchObject({ prompt: 'I very like it', answer: 'I really like it' });
    expect(items[1]?.example).toBe('Pick up milk.');
  });

  it('lists the same mistake once', () => {
    const items = buildReviewItems({
      corrections: [mistake(), mistake({ original: 'i very like it.' })],
      vocabulary: [],
      goodPhrases: [],
    });
    expect(items).toHaveLength(1);
  });

  it('keeps at most 40 items and mistakes first', () => {
    const words = Array.from({ length: 10 }, (_, i) => ({
      phrase: `word ${i}`,
      meaningVi: 'nghĩa',
      example: 'Example.',
    }));
    const corrections = Array.from({ length: 15 }, (_, i) => mistake({ original: `said ${i}` }));
    const phrases = Array.from({ length: 6 }, (_, i) => ({
      phrase: `phrase ${i}`,
      meaningVi: 'x',
    }));
    const items = buildReviewItems({ corrections, vocabulary: words, goodPhrases: phrases });
    expect(items).toHaveLength(31);
    expect(items.slice(0, 15).every((i) => i.kind === 'mistake')).toBe(true);
  });
});
