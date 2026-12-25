import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import {
  isHit,
  meetsTarget,
  normaliseAnswer,
  renderSection,
  replaceSection,
  scoreOutcomes,
} from './eval-corrections-lib.mjs';

// T058 (feature 012, SC-001): the pure functions of the accuracy measurement.

const SET = {
  sentences: [
    {
      sentence: "She don't like coffee.",
      kind: 'grammar',
      level: 'A2',
      acceptedCorrections: ["She doesn't like coffee."],
    },
    {
      sentence: 'I like apple.',
      kind: 'grammar',
      level: 'A1',
      acceptedCorrections: ['I like apples.', 'I like an apple.'],
    },
    { sentence: 'I like football.', kind: 'none', level: 'A1', acceptedCorrections: [] },
    { sentence: 'My name is Lan.', kind: 'none', level: 'A1', acceptedCorrections: [] },
  ],
};

describe('normaliseAnswer', () => {
  it('ignores case, extra spaces, the final mark and curly quotes', () => {
    assert.equal(normaliseAnswer('  She  doesn’t like COFFEE! '), "she doesn't like coffee");
    assert.equal(normaliseAnswer('I like apples.'), normaliseAnswer('i like apples'));
  });

  it('keeps the words: a different sentence stays different', () => {
    assert.notEqual(normaliseAnswer('I like apples.'), normaliseAnswer('I like an apple.'));
  });
});

describe('isHit', () => {
  it('accepts any one of several right answers', () => {
    assert.equal(isHit('I like an apple.', ['I like apples.', 'I like an apple.']), true);
    assert.equal(isHit('I liked apples.', ['I like apples.', 'I like an apple.']), false);
  });
});

describe('scoreOutcomes', () => {
  it('counts hits, misses and false alarms', () => {
    const report = scoreOutcomes(SET, [
      { cards: [{ corrected: "She doesn't like coffee." }] },
      { cards: [{ corrected: 'I liked apple.' }] },
      { cards: [] },
      { cards: [{ corrected: 'My name is Lan.' }] },
    ]);
    assert.deepEqual([report.mistaken.total, report.mistaken.hits], [2, 1]);
    assert.equal(report.mistaken.rate, 0.5);
    assert.deepEqual([report.correct.total, report.correct.falseAlarms], [2, 1]);
    assert.equal(report.mistaken.misses[0].sentence, 'I like apple.');
    assert.deepEqual(report.mistaken.misses[0].got, ['I liked apple.']);
    assert.equal(report.correct.alarms[0].sentence, 'My name is Lan.');
  });

  it('a hit needs only one accepted card among several', () => {
    const report = scoreOutcomes(SET, [
      { cards: [{ corrected: 'wrong' }, { corrected: "She doesn't like coffee." }] },
      { cards: [] },
      { cards: [] },
      { cards: [] },
    ]);
    assert.equal(report.mistaken.hits, 1);
  });

  it('counts a failed turn as a miss and never as a hit or a false alarm', () => {
    const report = scoreOutcomes(SET, [
      { failed: 'TIMEOUT' },
      { failed: 'LLM_RATE_LIMITED' },
      { failed: 'TIMEOUT' },
      { cards: [] },
    ]);
    assert.equal(report.failed, 3);
    assert.equal(report.mistaken.hits, 0);
    assert.equal(report.correct.falseAlarms, 0);
    assert.match(report.mistaken.misses[0].got[0], /failed: TIMEOUT/);
  });

  it('treats a missing outcome as failed', () => {
    assert.equal(scoreOutcomes(SET, []).failed, 4);
  });
});

describe('meetsTarget (SC-001)', () => {
  const report = (hits, alarms) => ({
    mistaken: { rate: hits / 50 },
    correct: { falseAlarms: alarms },
  });
  it('needs 80 % hits and at most 5 false alarms', () => {
    assert.equal(meetsTarget(report(40, 5)), true);
    assert.equal(meetsTarget(report(39, 0)), false);
    assert.equal(meetsTarget(report(50, 6)), false);
  });
});

describe('renderSection and replaceSection', () => {
  const report = scoreOutcomes(SET, [
    { cards: [{ corrected: "She doesn't like coffee." }] },
    { cards: [{ corrected: 'I liked apple.' }] },
    { cards: [] },
    { cards: [] },
  ]);

  it('writes the rates and lists every miss', () => {
    const text = renderSection(report, { date: '2026-12-20', model: 'model-x' });
    assert.match(text, /^## Feature 012 — correction accuracy \(SC-001\)/);
    assert.match(text, /1 of 2 \(50 %\)/);
    assert.match(text, /"I like apple\." — got "I liked apple\."/);
    assert.match(text, /not met/);
  });

  it('replaces its own section and leaves the others alone', () => {
    const section = renderSection(report, { date: '2026-12-20' });
    const doc = `# Metrics\n\n## Feature 003\n\ntext\n\n${section}\n## Feature 013\n\nlater\n`;
    const next = replaceSection(doc, renderSection(report, { date: '2026-12-21' }));
    assert.match(next, /Measured 2026-12-21/);
    assert.doesNotMatch(next, /Measured 2026-12-20/);
    assert.match(next, /## Feature 003\n\ntext/);
    assert.match(next, /## Feature 013\n\nlater/);
  });

  it('appends the section when it is not there yet', () => {
    const next = replaceSection(
      '# Metrics\n\n## Feature 003\n\ntext\n',
      renderSection(report, { date: 'd' }),
    );
    assert.match(next, /## Feature 003\n\ntext\n\n## Feature 012/);
  });
});

describe('the keyed set (R8)', () => {
  const set = JSON.parse(
    readFileSync('apps/conversation-svc/test/fixtures/correction-set.json', 'utf8'),
  );
  it('scores a perfect run as 100 % with no false alarm', () => {
    const outcomes = set.sentences.map((item) => ({
      cards: item.kind === 'none' ? [] : [{ corrected: item.acceptedCorrections[0] }],
    }));
    const report = scoreOutcomes(set, outcomes);
    assert.equal(report.mistaken.total, 50);
    assert.equal(report.mistaken.rate, 1);
    assert.equal(report.correct.total, 50);
    assert.equal(meetsTarget(report), true);
  });
});
