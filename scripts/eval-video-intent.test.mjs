import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { replaceSection } from './eval-corrections-lib.mjs';
import { meetsTarget, renderSection, scoreIntent } from './eval-video-intent-lib.mjs';

// T058 (feature 006, SC-001): the pure functions of the intent measurement.

const SET = {
  sentences: [
    { sentence: 'Show me a video of pho.', wants: true, kind: 'direct' },
    { sentence: 'I wonder how sushi is made.', wants: true, kind: 'implied' },
    { sentence: 'I like pho.', wants: false, kind: 'ordinary' },
    { sentence: 'I watch YouTube every night.', wants: false, kind: 'mention' },
  ],
};

describe('scoreIntent', () => {
  it('counts the four outcomes and computes precision and recall', () => {
    const report = scoreIntent(SET, [
      { offered: true },
      { offered: false },
      { offered: false },
      { offered: true },
    ]);
    assert.deepEqual(
      [report.truePositive, report.falseNegative, report.trueNegative, report.falsePositive],
      [1, 1, 1, 1],
    );
    assert.equal(report.recall, 0.5);
    assert.equal(report.precision, 0.5);
    assert.deepEqual(
      report.misses.map((m) => m.sentence),
      ['I wonder how sushi is made.'],
    );
    assert.deepEqual(
      report.falseOffers.map((m) => m.sentence),
      ['I watch YouTube every night.'],
    );
  });

  it('counts a failed turn as no offer: a miss for a wish, never a false offer', () => {
    const report = scoreIntent(SET, [
      { failed: 'TIMEOUT' },
      { offered: true },
      { failed: 'LLM_RATE_LIMITED' },
      { offered: false },
    ]);
    assert.equal(report.failed, 2);
    assert.equal(report.recall, 0.5);
    assert.equal(report.falsePositive, 0);
    assert.equal(report.misses[0].failed, 'TIMEOUT');
  });

  it('treats a missing outcome as failed', () => {
    const report = scoreIntent(SET, []);
    assert.equal(report.failed, 4);
    assert.equal(report.truePositive, 0);
  });

  it('has no precision when nothing was offered', () => {
    const report = scoreIntent(
      SET,
      SET.sentences.map(() => ({ offered: false })),
    );
    assert.equal(report.precision, null);
    assert.equal(meetsTarget(report), false);
  });
});

describe('meetsTarget (SC-001)', () => {
  const make = (truePositive, falseNegative, falsePositive) => {
    const sentences = [
      ...Array.from({ length: truePositive + falseNegative }, (_, i) => ({
        sentence: `w${i}`,
        wants: true,
        kind: 'direct',
      })),
      ...Array.from({ length: falsePositive }, (_, i) => ({
        sentence: `n${i}`,
        wants: false,
        kind: 'mention',
      })),
    ];
    const outcomes = [
      ...Array.from({ length: truePositive }, () => ({ offered: true })),
      ...Array.from({ length: falseNegative }, () => ({ offered: false })),
      ...Array.from({ length: falsePositive }, () => ({ offered: true })),
    ];
    return scoreIntent({ sentences }, outcomes);
  };

  it('needs recall of at least 85 % and precision of at least 90 %', () => {
    assert.equal(meetsTarget(make(17, 1, 1)), true); // recall 94 %, precision 94 %
    assert.equal(meetsTarget(make(15, 3, 0)), false); // recall 83 %
    assert.equal(meetsTarget(make(17, 1, 3)), false); // precision 85 %
    assert.equal(meetsTarget(make(17, 3, 0)), true); // recall 85 % exactly
  });
});

describe('renderSection and replaceSection', () => {
  const report = scoreIntent(SET, [
    { offered: true },
    { offered: false },
    { offered: false },
    { offered: true },
  ]);
  const section = renderSection(report, { date: '2026-12-16', model: 'a-model' });

  it('names the criterion, the figures and every miss and false offer', () => {
    assert.match(section, /^## Feature 006 — video intent \(SC-001\)\n/);
    assert.match(section, /1 of 2 \(50 %\)/);
    assert.match(section, /SC-001 \| not met/);
    assert.match(section, /\(implied\) "I wonder how sushi is made\."/);
    assert.match(section, /\(mention\) "I watch YouTube every night\."/);
  });

  it('replaces its own section and leaves the others', () => {
    const doc = `# Metrics\n\n## Other\n\ntext\n\n${section}\n## After\n\nmore\n`;
    const again = renderSection(
      scoreIntent(
        SET,
        SET.sentences.map((s) => ({ offered: s.wants })),
      ),
      {
        date: '2026-12-17',
        model: 'b',
      },
    );
    const next = replaceSection(doc, again);
    assert.match(next, /## Other\n\ntext/);
    assert.match(next, /## After\n\nmore/);
    assert.match(next, /2026-12-17/);
    assert.doesNotMatch(next, /2026-12-16/);
  });
});

describe('the intent set', () => {
  it('is the file the script reads, with 30 labelled sentences', () => {
    const set = JSON.parse(
      readFileSync('apps/conversation-svc/test/fixtures/video-intent-set.json', 'utf8'),
    );
    assert.equal(set.sentences.length, 30);
    for (const item of set.sentences) assert.equal(typeof item.wants, 'boolean');
  });
});
