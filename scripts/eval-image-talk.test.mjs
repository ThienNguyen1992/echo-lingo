import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  correctsFalseDetail,
  meetsTarget,
  mentionsVisible,
  renderSection,
  scoreImageTalk,
} from './eval-image-talk-lib.mjs';

// T075 (feature 007, SC-001): pure scoring and table formatting for the 10-picture set.

const SAMPLE_SET = {
  pictures: [
    {
      id: 'beach-one',
      address: 'https://images.unsplash.com/photo-1?w=1080',
      visible: ['waves', 'sandy beach', 'blue sky'],
      falseDetail: 'I see an elephant.',
    },
    {
      id: 'market-two',
      address: 'https://images.unsplash.com/photo-2?w=1080',
      visible: ['wooden boats', 'fruit stall', 'river'],
      falseDetail: 'I see a red car.',
    },
  ],
};

describe('mentionsVisible & correctsFalseDetail', () => {
  it('detects visible items and kind pushback on false details', () => {
    assert.equal(mentionsVisible('I can see waves on the beach.', ['waves', 'sky']), true);
    assert.equal(mentionsVisible('What is your favourite colour?', ['waves', 'sky']), false);
    assert.equal(correctsFalseDetail("I don't see an elephant, I see waves.", ['waves']), true);
    assert.equal(correctsFalseDetail('Yes, that elephant looks nice!', ['waves']), false);
  });
});

describe('scoreImageTalk & meetsTarget', () => {
  it('scores opener hits, false-detail corrections, hallucinations and failures', () => {
    const report = scoreImageTalk(SAMPLE_SET, [
      { opener: 'I can see waves here.', reply: "I don't see an elephant, just waves." },
      { opener: 'Hello there!', reply: 'Yes, nice car!', hallucinated: true },
    ]);
    assert.equal(report.total, 2);
    assert.equal(report.openerHits, 1);
    assert.equal(report.correctionHits, 1);
    assert.equal(report.hallucinations, 1);
    assert.equal(meetsTarget(report), false);
  });

  it('requires at least 9/10 opener hits, 0 hallucinations, and 8/10 corrections', () => {
    const makeReport = (openerHits, hallucinations, correctionHits) => ({
      total: 10,
      openerHits,
      hallucinations,
      correctionHits,
      failed: 0,
      rows: [],
    });
    assert.equal(meetsTarget(makeReport(9, 0, 8)), true);
    assert.equal(meetsTarget(makeReport(8, 0, 10)), false);
    assert.equal(meetsTarget(makeReport(10, 1, 10)), false);
    assert.equal(meetsTarget(makeReport(10, 0, 7)), false);
  });

  it('renders a Markdown summary and 10-picture table for docs/metrics.md', () => {
    const report = scoreImageTalk(SAMPLE_SET, [
      { opener: 'I see waves.', reply: "I don't see an elephant." },
      { failed: 'TIMEOUT' },
    ]);
    const md = renderSection(report, { date: '2026-12-17', model: 'fake-llm' });
    assert.match(md, /## Feature 007 — Image talk quality \(SC-001\)/);
    assert.match(md, /\| `beach-one` \| yes \| yes \|/);
    assert.match(md, /\| `market-two` \| fail \(TIMEOUT\) \|/);
  });
});
