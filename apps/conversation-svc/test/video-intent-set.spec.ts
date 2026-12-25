import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { z } from 'zod';

// T005, T057 (feature 006, SC-001): the shape and the counts of the labelled intent set.
const LabelledSentence = z.strictObject({
  sentence: z.string().trim().min(1).max(1000),
  /** True: a direct request or an implied wish to see something. False: the partner must not offer. */
  wants: z.boolean(),
  language: z.enum(['en', 'vi', 'mixed']),
  /** direct: asks to see something; implied: a wish without asking; mention/ordinary: must not trigger. */
  kind: z.enum(['direct', 'implied', 'mention', 'ordinary']),
  /** Why it is labelled so (for the report and for whoever reviews the set). */
  note: z.string().trim().min(1).max(200),
});
const LabelledSet = z.strictObject({
  description: z.string().min(1),
  sentences: z.array(LabelledSentence),
});

const FILE = join(__dirname, 'fixtures', 'video-intent-set.json');

describe('video-intent-set.json', () => {
  const set = LabelledSet.parse(JSON.parse(readFileSync(FILE, 'utf8')));

  const count = (pick: (item: (typeof set.sentences)[number]) => boolean) =>
    set.sentences.filter(pick).length;

  it('has 30 sentences: about 10 direct requests, 8 implied wishes and 12 that must not trigger', () => {
    expect(set.sentences).toHaveLength(30);
    expect(count((item) => item.kind === 'direct')).toBe(10);
    expect(count((item) => item.kind === 'implied')).toBe(8);
    expect(count((item) => !item.wants)).toBe(12);
  });

  it('labels the kinds consistently with `wants`', () => {
    for (const item of set.sentences) {
      expect(item.wants).toBe(item.kind === 'direct' || item.kind === 'implied');
    }
  });

  it('holds sentences that only mention videos, films or YouTube (the hard negatives)', () => {
    const mentions = set.sentences.filter((item) => item.kind === 'mention');
    expect(mentions.length).toBeGreaterThanOrEqual(6);
    for (const item of mentions) expect(item.wants).toBe(false);
  });

  it('holds 5 sentences in Vietnamese or mixed with English, wishes and non-wishes', () => {
    const other = set.sentences.filter((item) => item.language !== 'en');
    expect(other).toHaveLength(5);
    expect(other.some((item) => item.wants)).toBe(true);
    expect(other.some((item) => !item.wants)).toBe(true);
  });

  it('uses each sentence only once', () => {
    const texts = set.sentences.map((item) => item.sentence.toLowerCase());
    expect(new Set(texts).size).toBe(texts.length);
  });

  it('rejects a sentence that has no label', () => {
    expect(
      LabelledSentence.safeParse({ sentence: 'Hi', language: 'en', kind: 'ordinary', note: 'x' })
        .success,
    ).toBe(false);
    expect(
      LabelledSentence.safeParse({
        sentence: 'Hi',
        wants: false,
        language: 'fr',
        kind: 'ordinary',
        note: 'x',
      }).success,
    ).toBe(false);
  });
});
