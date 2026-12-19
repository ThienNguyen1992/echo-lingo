import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  CACHED_LIMIT_MS,
  FRESH_LIMIT_MS,
  countRepeats,
  fetchUsage,
  judgeSc005,
  judgeSc006,
  measureUsageDelta,
  median,
  renderSection,
  summariseTries,
} from './measure-images-lib.mjs';

describe('measure-images-lib timing and SC-005', () => {
  it('computes median and summarises timing tries against SC-005 thresholds', () => {
    assert.equal(median([]), null);
    assert.equal(median([100, 300, 200]), 200);
    assert.equal(median([100, 200, 300, 400]), 250);

    const tries = Array.from({ length: 10 }, (_, i) => ({
      ok: true,
      cards: 1,
      imagesMs: i === 9 ? 3500 : 800 + i * 50,
    }));
    const fresh = summariseTries(tries, FRESH_LIMIT_MS);
    assert.equal(fresh.tries, 10);
    assert.equal(fresh.withinLimit, 9);
    assert.equal(fresh.slowestMs, 3500);

    const cached = summariseTries(
      Array.from({ length: 10 }, () => ({ ok: true, cards: 1, imagesMs: 420 })),
      CACHED_LIMIT_MS,
    );
    assert.equal(judgeSc005(fresh, cached), true);

    const missed = [
      { ok: false, cards: 0, imagesMs: null },
      { ok: true, cards: 1, imagesMs: 3200 },
      ...tries.slice(2),
    ];
    assert.equal(judgeSc005(summariseTries(missed, FRESH_LIMIT_MS), cached), false);
  });
});

describe('measure-images-lib usage fetch', () => {
  it('fetches usage counters and computes upstream search deltas offline with fake fetch', async () => {
    const snapshots = [
      { day: '2026-12-17', searches: 4, cacheHits: 2, unsplash: 3, pexels: 1 },
      { day: '2026-12-17', searches: 4, cacheHits: 12, unsplash: 3, pexels: 1 },
    ];
    let calls = 0;
    const requestedUrls = [];
    const fakeFetch = async (url) => {
      requestedUrls.push(url);
      const body = snapshots[Math.min(calls++, snapshots.length - 1)];
      return { ok: true, status: 200, json: async () => body };
    };

    const measured = await measureUsageDelta(
      'http://media-svc.local:4003/',
      async () => 'done',
      fakeFetch,
    );
    assert.deepEqual(requestedUrls, [
      'http://media-svc.local:4003/images/usage',
      'http://media-svc.local:4003/images/usage',
    ]);
    assert.equal(measured.deltaSearches, 0);
    assert.equal(measured.deltaCacheHits, 10);
    assert.equal(measured.result, 'done');

    await assert.rejects(
      () =>
        fetchUsage('http://media-svc.local:4003', async () => ({
          ok: false,
          status: 503,
        })),
      /503/,
    );
  });
});

describe('measure-images-lib SC-006 & Markdown', () => {
  it('judges SC-006 on repeat searches and duplicate cards, and renders Markdown', () => {
    assert.equal(countRepeats([['unsplash:1', 'unsplash:2'], ['pexels:3']]), 0);
    assert.equal(countRepeats([['unsplash:1', 'unsplash:2', 'unsplash:1']]), 1);

    assert.equal(judgeSc006({ cachedTries: 10, deltaSearches: 0, repeats: 0 }), true);
    assert.equal(judgeSc006({ cachedTries: 10, deltaSearches: 1, repeats: 0 }), false);
    assert.equal(judgeSc006({ cachedTries: 10, deltaSearches: 0, repeats: 1 }), false);

    const md = renderSection({
      date: '2026-12-17',
      model: 'fake-llm',
      fresh: { tries: 10, answered: 10, withinLimit: 10, medianMs: 450, slowestMs: 900 },
      cached: { tries: 10, answered: 10, withinLimit: 10, medianMs: 120, slowestMs: 250 },
      deltaSearches: 0,
      deltaCacheHits: 10,
      repeats: 0,
      sc005: true,
      sc006: true,
    });
    assert.match(md, /## Feature 007 — picture speed and reuse \(SC-005, SC-006\)/);
    assert.match(md, /\| SC-005 \| met \|/);
    assert.match(md, /\| SC-006 \| met \|/);
  });
});
