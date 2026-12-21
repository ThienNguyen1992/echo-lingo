import { toHistoryCorrections } from '../src/weaknesses/weakness-history.repository';

// Feature 014 (T006): a stored correction with a category outside the closed list must never
// reach the calculator as an unknown key (it would have no Vietnamese name).

const stored = (category: unknown) => ({
  original: 'I go yesterday',
  corrected: 'I went yesterday',
  explanationVi: 'Quá khứ đơn.',
  type: 'grammar',
  category,
});

describe('toHistoryCorrections', () => {
  it('keeps a known category', () => {
    expect(toHistoryCorrections([stored('tense')])[0]?.category).toBe('tense');
  });

  it.each([['not_a_category'], [''], [42], [null], [undefined]])(
    'reads %p as "other"',
    (category) => {
      expect(toHistoryCorrections([stored(category)])[0]?.category).toBe('other');
    },
  );

  it('skips entries without the three texts and ignores a non-array column', () => {
    expect(toHistoryCorrections([{ original: 'x' }, null, 'text'])).toEqual([]);
    expect(toHistoryCorrections(null)).toEqual([]);
  });
});
