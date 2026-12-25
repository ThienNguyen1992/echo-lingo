import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { replaceSection } from './eval-corrections-lib.mjs';
import { meetsTarget, renderSection, scoreImageIntent } from './eval-image-intent-lib.mjs';

// T076 (feature 007, SC-002): pure scoring and report formatting for the 30-sentence picture intent set.

const SET = {
  sentences: [
    ...Array.from({ length: 10 }, (_, i) => ({
      sentence: `Place ${i}`,
      wants: true,
      language: 'en',
    })),
    ...Array.from({ length: 20 }, (_, i) => ({
      sentence: `Ordinary ${i}`,
      wants: false,
      language: 'vi',
    })),
  ],
};

describe('scoreImageIntent & meetsTarget (SC-002)', () => {
  it('meets SC-002 when >= 8/10 place sentences and <= 1/20 ordinary sentences show a picture', () => {
    const outcomes = [
      ...Array.from({ length: 8 }, () => ({ shown: true })),
      ...Array.from({ length: 2 }, () => ({ shown: false })),
      { shown: true },
      ...Array.from({ length: 19 }, () => ({ shown: false })),
    ];
    const report = scoreImageIntent(SET, outcomes);
    assert.equal(report.truePositive, 8);
    assert.equal(report.falsePositive, 1);
    assert.equal(meetsTarget(report), true);
  });

  it('fails SC-002 when fewer than 8/10 show or more than 1/20 ordinary show', () => {
    const tooFew = scoreImageIntent(SET, [
      ...Array.from({ length: 7 }, () => ({ shown: true })),
      ...Array.from({ length: 23 }, () => ({ shown: false })),
    ]);
    assert.equal(meetsTarget(tooFew), false);

    const tooMany = scoreImageIntent(SET, [
      ...Array.from({ length: 10 }, () => ({ shown: true })),
      { shown: true },
      { shown: true },
      ...Array.from({ length: 18 }, () => ({ shown: false })),
    ]);
    assert.equal(meetsTarget(tooMany), false);
  });

  it('counts failed turns as not shown and lists misses in renderSection', () => {
    const outcomes = [
      { failed: 'TIMEOUT' },
      ...Array.from({ length: 9 }, () => ({ shown: true })),
      ...Array.from({ length: 20 }, () => ({ shown: false })),
    ];
    const report = scoreImageIntent(SET, outcomes);
    assert.equal(report.failed, 1);
    assert.equal(report.misses[0]?.failed, 'TIMEOUT');
    const md = renderSection(report, { date: '2026-12-17', model: 'fake-llm' });
    assert.match(md, /## Feature 007 — picture intent \(SC-002\)/);
    assert.match(md, /Place 0.*failed: TIMEOUT/);
    const replaced = replaceSection(
      `# Metrics\n\n${md}`,
      renderSection(report, { date: '2026-12-18', model: 'm2' }),
    );
    assert.match(replaced, /2026-12-18/);
    assert.doesNotMatch(replaced, /2026-12-17/);
  });

  it('matches the 30-sentence fixture file', () => {
    const set = JSON.parse(
      readFileSync('apps/conversation-svc/test/fixtures/image-intent-set.json', 'utf8'),
    );
    assert.equal(set.sentences.length, 30);
  });
});
