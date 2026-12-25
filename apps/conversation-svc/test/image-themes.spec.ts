import { IMAGE_LIMITS, IMAGE_THEME_IDS, ImageSubject } from '@echo-lingo/contracts';

import { chooseTheme, pickSubject, THEME_SUBJECTS } from '../src/images/image-themes';

// T046 (feature 007, research R9): the English subjects of each theme, and a random pick with an
// injected source of numbers.

describe('THEME_SUBJECTS', () => {
  it('has several valid subjects for each of the eight themes', () => {
    expect(IMAGE_THEME_IDS).toHaveLength(8);
    for (const id of IMAGE_THEME_IDS) {
      const subjects = THEME_SUBJECTS[id];
      expect(subjects.length).toBeGreaterThanOrEqual(4);
      for (const subject of subjects) {
        expect(ImageSubject.safeParse(subject).success).toBe(true);
        expect(subject.length).toBeLessThanOrEqual(IMAGE_LIMITS.SUBJECT_MAX);
      }
      expect(new Set(subjects).size).toBe(subjects.length);
    }
  });
});

describe('pickSubject', () => {
  it('takes the subject the random source points at, and never goes out of range', () => {
    const subjects = THEME_SUBJECTS.markets;
    expect(pickSubject('markets', () => 0)).toBe(subjects[0]);
    expect(pickSubject('markets', () => 0.999_999)).toBe(subjects.at(-1));
    expect(pickSubject('markets', () => 1)).toBe(subjects.at(-1));
  });
});

describe('chooseTheme', () => {
  it('keeps a theme and "own" as they are', () => {
    expect(chooseTheme('food', 'food')).toBe('food');
    expect(chooseTheme('own', null)).toBe('own');
  });

  it('turns a surprise into a theme other than the last one', () => {
    for (const last of IMAGE_THEME_IDS) {
      for (const point of [0, 0.3, 0.6, 0.99]) {
        const chosen = chooseTheme('surprise', last, () => point);
        expect(chosen).not.toBe(last);
        expect(IMAGE_THEME_IDS).toContain(chosen);
      }
    }
  });

  it('never turns a surprise into "own", and works with no earlier talk or after an own one', () => {
    expect(IMAGE_THEME_IDS).toContain(chooseTheme('surprise', null, () => 0));
    expect(chooseTheme('surprise', 'own', () => 0)).toBe(IMAGE_THEME_IDS[0]);
  });
});
