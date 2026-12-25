import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { replaceSection } from './eval-corrections-lib.mjs';
import { judgeSc005, median, renderTimingSection, summariseTries } from './measure-videos-lib.mjs';

// T059 (feature 006, SC-005): the pure functions of the timing measurement.

const tries = (times) => times.map((videosMs) => ({ ok: videosMs !== null, videosMs }));

describe('median', () => {
  it('takes the middle, or the mean of the two middle ones', () => {
    assert.equal(median([3, 1, 2]), 2);
    assert.equal(median([4, 1, 2, 3]), 2.5);
    assert.equal(median([]), null);
  });
});

describe('summariseTries', () => {
  it('counts the tries within the limit and finds the median and the slowest', () => {
    const summary = summariseTries(tries([800, 900, 1500, 2500, 3000, 3500]), 3000);
    assert.equal(summary.tries, 6);
    assert.equal(summary.withCards, 6);
    assert.equal(summary.withinLimit, 5);
    assert.equal(summary.medianMs, 2000);
    assert.equal(summary.maxMs, 3500);
  });

  it('counts a try without cards as too slow, never as fast', () => {
    const summary = summariseTries(tries([500, null, 600]), 3000);
    assert.equal(summary.tries, 3);
    assert.equal(summary.withCards, 2);
    assert.equal(summary.withinLimit, 2);
    assert.equal(judgeSc005(summary, summary).freshShare, 2 / 3);
  });

  it('has no median and no slowest when nothing came', () => {
    const summary = summariseTries(tries([null, null]), 3000);
    assert.equal(summary.medianMs, null);
    assert.equal(summary.maxMs, null);
  });
});

describe('judgeSc005', () => {
  const series = (within, total, limitMs) => ({ tries: total, withinLimit: within, limitMs });

  it('needs 9 of 10 within the limit for a new topic and for a cached one', () => {
    assert.deepEqual(
      [
        judgeSc005(series(9, 10, 3000), series(9, 10, 1000)).freshOk,
        judgeSc005(series(9, 10, 3000), series(9, 10, 1000)).cachedOk,
      ],
      [true, true],
    );
    assert.equal(judgeSc005(series(8, 10, 3000), series(10, 10, 1000)).freshOk, false);
    assert.equal(judgeSc005(series(10, 10, 3000), series(8, 10, 1000)).cachedOk, false);
  });

  it('fails when there were no tries', () => {
    const none = series(0, 0, 3000);
    assert.equal(judgeSc005(none, none).freshOk, false);
  });
});

describe('renderTimingSection', () => {
  const fresh = summariseTries(tries([1200, 1400, 1600]), 3000);
  const cached = summariseTries(tries([100, 120, 1500]), 1000);
  const section = renderTimingSection(fresh, cached, {
    date: '2026-12-16',
    model: 'a-model',
    source: 'the fake searcher',
  });

  it('names the criterion, both series and the verdict', () => {
    assert.match(section, /^## Feature 006 — time to the video cards \(SC-005\)\n/);
    assert.match(section, /New \(never searched\) \| 3 of 3 within 3\.00 s/);
    assert.match(section, /Searched before \(cache\) \| 2 of 3 within 1\.00 s/);
    assert.match(section, /SC-005: not met/);
  });

  it('replaces its own section and leaves the others', () => {
    const doc = `# Metrics\n\n## Other\n\ntext\n\n${section}\n## After\n\nmore\n`;
    const next = replaceSection(
      doc,
      renderTimingSection(fresh, fresh, { date: '2026-12-17', model: 'b', source: 's' }),
    );
    assert.match(next, /## Other\n\ntext/);
    assert.match(next, /## After\n\nmore/);
    assert.match(next, /2026-12-17/);
    assert.doesNotMatch(next, /2026-12-16/);
  });
});
