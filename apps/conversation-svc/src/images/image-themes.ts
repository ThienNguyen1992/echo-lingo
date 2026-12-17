import { IMAGE_THEME_IDS } from '@echo-lingo/contracts';
import type { ImageStoredTheme, ImageThemeChoice, ImageThemeId } from '@echo-lingo/contracts';

/** A source of numbers in [0, 1): `Math.random` in the service, a fixed one in a test. */
export type RandomSource = () => number;

/**
 * Research R9: the English subjects each Image talk theme is searched for. Several per theme, so two
 * conversations on "markets" rarely open with the same photo. Each is 1–80 characters, no `;`.
 */
export const THEME_SUBJECTS: Readonly<Record<ImageThemeId, readonly string[]>> = {
  markets: [
    'fruit market',
    'street market',
    'floating market',
    'vegetable stall',
    'fish market',
    'night market',
  ],
  travel: [
    'beach holiday',
    'mountain village',
    'old town street',
    'airport travelers',
    'train trip',
  ],
  food: ['family dinner', 'street food', 'noodle soup', 'cooking at home', 'breakfast table'],
  family: [
    'family picnic',
    'grandparents and children',
    'family walking together',
    'birthday party',
  ],
  nature: ['waterfall', 'forest path', 'rice fields', 'sunrise over mountains', 'lake and boats'],
  city: [
    'busy city street',
    'city traffic',
    'people crossing a street',
    'city park',
    'cafe in the city',
  ],
  work: [
    'office meeting',
    'people working at laptops',
    'farmer at work',
    'shop owner',
    'workers in a factory',
  ],
  sports: [
    'football match',
    'people running',
    'badminton players',
    'swimming pool',
    'cycling race',
  ],
};

/** An index in `[0, length)` from a random source, never out of range even for a source that returns 1. */
function indexOf(length: number, random: RandomSource): number {
  return Math.min(length - 1, Math.floor(random() * length));
}

/**
 * What the learner chose becomes the theme that is stored: a theme stays, `own` stays, and `surprise` is
 * a theme other than the learner's last Image talk when there is another to take (R9).
 */
export function chooseTheme(
  choice: ImageThemeChoice,
  last: ImageStoredTheme | null,
  random: RandomSource = Math.random,
): ImageStoredTheme {
  if (choice !== 'surprise') return choice;
  const others = IMAGE_THEME_IDS.filter((id) => id !== last);
  const pool = others.length > 0 ? others : IMAGE_THEME_IDS;
  return pool[indexOf(pool.length, random)] ?? IMAGE_THEME_IDS[0];
}

/** One English subject of a theme, picked at random. */
export function pickSubject(theme: ImageThemeId, random: RandomSource = Math.random): string {
  const subjects = THEME_SUBJECTS[theme];
  return subjects[indexOf(subjects.length, random)] ?? subjects[0] ?? theme;
}
