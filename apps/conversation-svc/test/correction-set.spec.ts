import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { CEFR_LEVELS, MISTAKE_KINDS } from '@echo-lingo/contracts';
import { z } from 'zod';

// T004 (feature 012): the shape of the keyed set; the counts are checked once it is filled (T057).
const KeyedSentence = z.strictObject({
  sentence: z.string().trim().min(1).max(1000),
  /** `none`: a correct sentence that must get no correction. */
  kind: z.enum([...MISTAKE_KINDS, 'none']),
  /** Every accepted corrected sentence (several answers can be right); empty for `none`. */
  acceptedCorrections: z.array(z.string().trim().min(1).max(1000)),
  level: z.enum(CEFR_LEVELS),
});
const KeyedSet = z.strictObject({
  description: z.string().min(1),
  sentences: z.array(KeyedSentence),
});

const FILE = join(__dirname, 'fixtures', 'correction-set.json');

describe('correction-set.json', () => {
  const set = KeyedSet.parse(JSON.parse(readFileSync(FILE, 'utf8')));

  it('has the keyed shape', () => {
    expect(Array.isArray(set.sentences)).toBe(true);
  });

  it('gives every mistaken sentence an answer and no correct one', () => {
    for (const item of set.sentences) {
      if (item.kind === 'none') expect(item.acceptedCorrections).toEqual([]);
      else expect(item.acceptedCorrections.length).toBeGreaterThan(0);
    }
  });

  it('refuses a malformed entry', () => {
    const bad = { description: 'x', sentences: [{ sentence: '', kind: 'none', level: 'A1' }] };
    expect(KeyedSet.safeParse(bad).success).toBe(false);
  });
});
