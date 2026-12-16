import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { z } from 'zod';

// T005 (feature 006, SC-001): the shape of the labelled intent set. T057 fills it and adds the counts.
const LabelledSentence = z.strictObject({
  sentence: z.string().trim().min(1).max(1000),
  /** True: a direct request or an implied wish to see something. False: the partner must not offer. */
  wants: z.boolean(),
  language: z.enum(['en', 'vi', 'mixed']),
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

  it('has the labelled shape', () => {
    expect(Array.isArray(set.sentences)).toBe(true);
  });

  it('uses each sentence only once', () => {
    const texts = set.sentences.map((item) => item.sentence.toLowerCase());
    expect(new Set(texts).size).toBe(texts.length);
  });

  it('rejects a sentence that has no label', () => {
    expect(LabelledSentence.safeParse({ sentence: 'Hi', language: 'en', note: 'x' }).success).toBe(
      false,
    );
    expect(
      LabelledSentence.safeParse({ sentence: 'Hi', wants: false, language: 'fr', note: 'x' })
        .success,
    ).toBe(false);
  });
});
