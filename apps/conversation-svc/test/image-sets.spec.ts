import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { z } from 'zod';

// T007 (feature 007): the shape of the two labelled sets. The counts (30 sentences, 10 pictures) are
// checked when the sets are filled in (T075, T076).
const IntentSentence = z.strictObject({
  sentence: z.string().trim().min(1).max(1000),
  /** True: a picture would help here. False: the partner must not show one. */
  wants: z.boolean(),
  language: z.enum(['en', 'vi', 'mixed']),
  /** Why it is labelled so (for the report and for whoever reviews the set). */
  note: z.string().trim().min(1).max(200),
});
const IntentSet = z.strictObject({
  description: z.string().min(1),
  sentences: z.array(IntentSentence),
});

const EvalPicture = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]{3,40}$/),
  /** A public photo address on one of the two photo services. */
  address: z.url({ protocol: /^https$/, hostname: /^images\.(unsplash|pexels)\.com$/ }),
  /** What can really be seen, written by hand. */
  visible: z.array(z.string().trim().min(1)).min(3),
  /** A deliberate false statement about the picture ("two dogs" for one cat). */
  falseDetail: z.string().trim().min(1),
  /** What the partner should do with the false statement. */
  expected: z.string().trim().min(1),
});
const EvalSet = z.strictObject({
  description: z.string().min(1),
  pictures: z.array(EvalPicture),
});

const read = (name: string): unknown =>
  JSON.parse(readFileSync(join(__dirname, 'fixtures', name), 'utf8'));

describe('image-intent-set.json', () => {
  it('has 30 distinct sentences: 20 ordinary and 10 places/objects in English and Vietnamese (T076)', () => {
    const set = IntentSet.parse(read('image-intent-set.json'));
    expect(set.description).toContain('SC-002');
    expect(set.sentences).toHaveLength(30);
    expect(set.sentences.filter((s) => !s.wants)).toHaveLength(20);
    expect(set.sentences.filter((s) => s.wants)).toHaveLength(10);
    expect(set.sentences.filter((s) => s.language !== 'en').length).toBeGreaterThanOrEqual(5);
    expect(set.sentences.some((s) => s.wants && s.language !== 'en')).toBe(true);
    expect(set.sentences.some((s) => !s.wants && s.language !== 'en')).toBe(true);
    expect(new Set(set.sentences.map((s) => s.sentence.toLowerCase())).size).toBe(30);
  });

  it('refuses a sentence without a label', () => {
    expect(
      IntentSet.safeParse({
        description: 'x',
        sentences: [{ sentence: 'I want to visit Da Nang', language: 'en', note: 'a place' }],
      }).success,
    ).toBe(false);
  });
});

describe('image-eval-set.json', () => {
  it('has 10 distinct pictures with valid hosts, visible items and false details (T075)', () => {
    const set = EvalSet.parse(read('image-eval-set.json'));
    expect(set.description).toContain('SC-001');
    expect(set.pictures).toHaveLength(10);
    expect(new Set(set.pictures.map((p) => p.id)).size).toBe(10);
    expect(new Set(set.pictures.map((p) => p.address)).size).toBe(10);
  });

  it('refuses a picture from another host or with too few visible things', () => {
    const base = {
      id: 'market-boats',
      address: 'https://images.unsplash.com/photo-1',
      visible: ['boats', 'fruit', 'river'],
      falseDetail: 'two dogs',
      expected: 'point to what is really there',
    };
    expect(EvalSet.safeParse({ description: 'x', pictures: [base] }).success).toBe(true);
    expect(
      EvalSet.safeParse({
        description: 'x',
        pictures: [{ ...base, address: 'https://example.com/a.jpg' }],
      }).success,
    ).toBe(false);
    expect(
      EvalSet.safeParse({ description: 'x', pictures: [{ ...base, visible: ['boats'] }] }).success,
    ).toBe(false);
  });
});
