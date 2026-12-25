import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { TOPIC_CATEGORIES, TOPIC_LEVELS } from '@echo-lingo/contracts';

import { loadPresets } from '../src/topics/preset-topics';

// T017 (feature 005, US1): the ready-made topics are valid content.

describe('preset topic files', () => {
  const presets = loadPresets();

  it('are 17 valid topics with unique slugs', () => {
    expect(presets).toHaveLength(17);
    expect(new Set(presets.map((p) => p.slug)).size).toBe(17);
    expect(new Set(presets.map((p) => p.title)).size).toBe(17);
  });

  it('give every topic 2–4 goals and 6–10 different words (FR-002)', () => {
    for (const preset of presets) {
      expect(preset.scenario.goals.length).toBeGreaterThanOrEqual(2);
      expect(preset.scenario.goals.length).toBeLessThanOrEqual(4);
      expect(preset.targetWords.length).toBeGreaterThanOrEqual(6);
      expect(preset.targetWords.length).toBeLessThanOrEqual(10);
    }
  });

  it('have at least five topics in each category (seven situations) and every level A1–C1', () => {
    for (const category of TOPIC_CATEGORIES) {
      expect(presets.filter((p) => p.category === category).length).toBeGreaterThanOrEqual(5);
    }
    // The teacher's list adds the airport and a guided city tour (2026-12-13).
    expect(presets.filter((p) => p.category === 'situations')).toHaveLength(7);
    for (const level of TOPIC_LEVELS) {
      expect(presets.some((p) => p.level === level)).toBe(true);
    }
  });

  it('list the irregular forms of the verbs among the words', () => {
    const forms = new Map(
      presets.flatMap((p) => p.targetWords).map((word) => [word.text, word.forms]),
    );
    expect(forms.get('buy')).toEqual(['bought']);
    expect(forms.get('eat')).toEqual(['ate', 'eaten']);
    expect(forms.get('take')).toEqual(['took']);
  });

  it('hash each file, so a changed file has a different hash', () => {
    expect(new Set(presets.map((p) => p.contentHash)).size).toBe(17);
  });
});

describe('loadPresets rejects bad files', () => {
  const dir = mkdtempSync(join(tmpdir(), 'presets-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const good = loadPresets().map(({ contentHash: _hash, ...rest }) => rest)[0];

  it('a topic with one goal is refused, naming the file and the field', () => {
    const bad = { ...good, scenario: { ...good?.scenario, goals: ['only one'] } };
    writeFileSync(join(dir, 'bad.json'), JSON.stringify(bad));
    expect(() => loadPresets(dir)).toThrow(/bad\.json.*scenario\.goals/);
  });

  it('a repeated slug is refused', () => {
    rmSync(join(dir, 'bad.json'));
    writeFileSync(join(dir, 'a.json'), JSON.stringify(good));
    writeFileSync(join(dir, 'b.json'), JSON.stringify(good));
    expect(() => loadPresets(dir)).toThrow(/repeats a slug/);
  });
});
