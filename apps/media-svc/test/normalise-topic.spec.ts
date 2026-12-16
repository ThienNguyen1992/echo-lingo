import { normaliseTopic } from '../src/videos/normalise-topic';

// T007 (feature 006, FR-014): casing, spacing and punctuation do not make a new topic.
describe('normaliseTopic', () => {
  it('lowers case, drops punctuation and collapses spaces', () => {
    expect(normaliseTopic('  How  Pho   is MADE!! ')).toBe('how pho is made');
    expect(normaliseTopic('how, pho is made?')).toBe('how pho is made');
  });

  it('keeps letters and digits of any language', () => {
    expect(normaliseTopic('Phở Hà Nội 2024')).toBe('phở hà nội 2024');
  });

  it('treats composed and decomposed accents alike', () => {
    expect(normaliseTopic('Phở')).toBe(normaliseTopic('Phở'));
  });

  it('cuts to 120 characters', () => {
    expect(normaliseTopic('a'.repeat(300))).toHaveLength(120);
  });

  it('gives an empty key for a topic of punctuation only', () => {
    expect(normaliseTopic(' ?!… ')).toBe('');
  });
});
