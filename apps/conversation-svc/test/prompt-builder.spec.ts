import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { CEFR_LEVELS } from '@echo-lingo/contracts';

import { FreeTalkMode } from '../src/modes/free-talk.mode';
import { PromptBuilder } from '../src/prompts/prompt-builder';
import { PROMPT_VERSION, PROMPTS_DIR, PromptBundle } from '../src/prompts/prompt-bundle';

// T054 (feature 003, US3): the partner's system instruction for every CEFR level. A snapshot change
// means the instructions changed meaning: review it and bump PROMPT_VERSION.

const bundle = PromptBundle.load();
const build = (level: (typeof CEFR_LEVELS)[number]) =>
  PromptBuilder.standard(bundle, level, new FreeTalkMode());

describe('PromptBuilder.standard for each CEFR level', () => {
  it('uses bundle version 6 (role-play.v6 and topic-generator.v6 added; free-talk text is unchanged)', () => {
    expect(PROMPT_VERSION).toBe(6);
    expect(bundle.versionFor('free')).toBe('free@6');
  });

  it.each(CEFR_LEVELS)('%s', (level) => {
    const text = build(level);
    expect(text).toMatchSnapshot();

    // Only the learner's own level section, with the level filled in.
    expect(text).toContain(`The learner's English level is ${level}`);
    expect(text).toContain(`### How to speak at ${level}`);
    expect(text).not.toContain('{{level}}');
    for (const other of CEFR_LEVELS.filter((l) => l !== level)) {
      expect(text).not.toContain(`How to speak at ${other}`);
    }

    // Correction, length, safety and English-only rules are always there.
    expect(text).toContain('## When the learner makes a mistake');
    expect(text).toMatch(/Never use the words "mistake", "wrong", "incorrect"/);
    expect(text).toContain('do not invent one');
    expect(text).toContain('Write at most 3 short sentences');
    expect(text).toContain('Reply in English only.');
    expect(text).toContain('## Staying safe');
  });

  it('keeps the order persona → level → correction → length → safety → mode', () => {
    const text = build('B1');
    const order = [
      '## Who you are',
      '## The learner',
      '## When the learner makes a mistake',
      '## How you reply',
      '## Staying safe',
      '## This conversation: free talk',
    ].map((heading) => text.indexOf(heading));
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('simplifies at A1 and speaks freely at C2', () => {
    expect(build('A1')).toMatch(/No idioms/);
    expect(build('C2')).toMatch(/Do not simplify/);
  });
});

describe('PromptBundle versions', () => {
  it('takes each part from its newest file not above the bundle version', () => {
    const dir = mkdtempSync(join(tmpdir(), 'prompts-'));
    try {
      writeFileSync(join(dir, 'persona.v1.md'), 'persona one\r\n');
      writeFileSync(join(dir, 'persona.v2.md'), 'persona two');
      writeFileSync(join(dir, 'levels.v2.md'), 'levels two');
      writeFileSync(join(dir, 'notes.txt'), 'ignored');

      const v1 = PromptBundle.load(dir, 1);
      expect(v1.part('persona')).toBe('persona one');
      expect(v1.has('levels')).toBe(false);
      expect(v1.has('notes')).toBe(false);

      const v3 = PromptBundle.load(dir, 3);
      expect(v3.part('persona')).toBe('persona two');
      expect(v3.part('levels')).toBe('levels two');
      expect(v3.versionFor('free')).toBe('free@3');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('loads role-play.v5 at bundle version 5 while v4 keeps role-play.v1', () => {
    const v4 = PromptBundle.load(PROMPTS_DIR, 4);
    const v5 = PromptBundle.load(PROMPTS_DIR, 5);
    expect(v4.part('role-play')).not.toContain('off-topic');
    expect(v5.part('role-play')).toContain('always return immediately to the scene');
    expect(v5.part('role-play')).toContain('Never praise, compliment, or comment on the words');
    expect(v5.part('free-talk')).toBe(v4.part('free-talk'));
  });

  it('loads role-play.v6 and topic-generator.v6 at bundle version 6 while v5 keeps the older parts', () => {
    const v5 = PromptBundle.load(PROMPTS_DIR, 5);
    const v6 = PromptBundle.load(PROMPTS_DIR, 6);
    expect(v5.part('role-play')).not.toContain('passive');
    expect(v6.part('role-play')).toContain('take the lead');
    expect(v6.part('role-play').replace(/\s+/g, ' ')).toContain(
      'Never stay on the same goal for more than two turns',
    );
    expect(v6.part('role-play')).toContain('Never praise, compliment, or comment on the words');
    expect(v5.part('topic-generator')).not.toContain('diacritics');
    expect(v6.part('topic-generator')).toContain('with all diacritics');
    expect(v6.part('free-talk')).toBe(v5.part('free-talk'));
  });
});
