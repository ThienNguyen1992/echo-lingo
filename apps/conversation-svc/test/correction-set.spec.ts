import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { CEFR_LEVELS, MISTAKE_KINDS } from '@echo-lingo/contracts';
import { z } from 'zod';

// T004, T057 (feature 012, SC-001): the shape of the keyed set and its counts.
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

  it('has 50 mistaken and 50 correct sentences, each one only once', () => {
    const mistaken = set.sentences.filter((item) => item.kind !== 'none');
    const correct = set.sentences.filter((item) => item.kind === 'none');
    expect(mistaken).toHaveLength(50);
    expect(correct).toHaveLength(50);
    const all = set.sentences.map((item) => item.sentence.toLowerCase());
    expect(new Set(all).size).toBe(all.length);
  });

  it('plants grammar and wording mistakes at every level A1 to B2', () => {
    const kinds = new Set(set.sentences.map((item) => item.kind));
    expect(kinds).toEqual(new Set(['grammar', 'wording', 'none']));
    for (const level of ['A1', 'A2', 'B1', 'B2']) {
      const here = set.sentences.filter((item) => item.level === level);
      expect(here.some((item) => item.kind === 'none')).toBe(true);
      expect(here.some((item) => item.kind !== 'none')).toBe(true);
    }
  });

  it('never accepts the mistaken sentence itself as its correction', () => {
    for (const item of set.sentences) {
      expect(item.acceptedCorrections).not.toContain(item.sentence);
    }
  });

  it('refuses a malformed entry', () => {
    const bad = { description: 'x', sentences: [{ sentence: '', kind: 'none', level: 'A1' }] };
    expect(KeyedSet.safeParse(bad).success).toBe(false);
  });
});
