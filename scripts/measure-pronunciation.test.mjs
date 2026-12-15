import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  gigabytes,
  parseClipName,
  percentile,
  rowOf,
  seconds,
  summarise,
  summariseRows,
} from './measure-pronunciation-lib.mjs';

describe('measure-pronunciation-lib (T088)', () => {
  it('reads the sentence id and the note from a clip name', () => {
    assert.deepEqual(parseClipName('th-sounds-01.wav'), {
      sentenceId: 'th-sounds-01',
      note: '',
      type: 'audio/wav',
    });
    assert.deepEqual(parseClipName('final-consonants-03__dropped-t.WEBM'), {
      sentenceId: 'final-consonants-03',
      note: 'dropped-t',
      type: 'audio/webm',
    });
  });

  it('ignores files that are not clips of a sentence', () => {
    for (const name of ['notes.txt', 'th-sounds.wav', 'th-sounds-1.wav', 'README', '.wav']) {
      assert.equal(parseClipName(name), null, name);
    }
  });

  it('takes percentiles by the nearest-rank rule', () => {
    const values = [5, 1, 4, 2, 3, 10, 9, 8, 7, 6];
    assert.equal(percentile(values, 50), 5);
    assert.equal(percentile(values, 95), 10);
    assert.equal(percentile(values, 0), 1);
    assert.equal(percentile([], 50), null);
  });

  it('summarises a list and says nothing about an empty one', () => {
    assert.deepEqual(summarise([4, 2, 6]), { count: 3, min: 2, median: 4, p95: 6, max: 6 });
    assert.equal(summarise([]), null);
  });

  it('builds a row from the timings the service reports, and an error row without them', () => {
    const clip = { sentenceId: 'th-sounds-01', note: 'x' };
    const ok = rowOf(clip, 'a.wav', 3100, {
      quality: 'ok',
      overall: 72,
      timingsMs: { decode: 40, assess: 2900, reference: 120 },
    });
    assert.deepEqual(
      [ok.quality, ok.overall, ok.decodeMs, ok.assessMs, ok.referenceMs],
      ['ok', 72, 40, 2900, 120],
    );
    const failed = rowOf(clip, 'b.wav', 50, null);
    assert.deepEqual([failed.quality, failed.overall, failed.assessMs], ['error', null, null]);
  });

  it('counts failed and unusable calls and leaves failures out of the timings', () => {
    const clip = { sentenceId: 'th-sounds-01', note: '' };
    const rows = [
      rowOf(clip, '1', 1000, {
        quality: 'ok',
        overall: 80,
        timingsMs: { decode: 1, assess: 900, reference: 0 },
      }),
      rowOf(clip, '2', 2000, {
        quality: 'unusable',
        overall: null,
        timingsMs: { decode: 1, assess: 1900, reference: 0 },
      }),
      rowOf(clip, '3', 10, null),
    ];
    const summary = summariseRows(rows);
    assert.equal(summary.failed, 1);
    assert.equal(summary.unusable, 1);
    assert.equal(summary.assessMs.count, 2);
    assert.equal(summary.wallMs.count, 3);
  });

  it('prints seconds and gigabytes', () => {
    assert.equal(seconds(1234), '1.2 s');
    assert.equal(seconds(null), '-');
    assert.equal(gigabytes(3 * 1024 ** 3), '3.00 GB');
    assert.equal(gigabytes(null), 'unknown');
  });
});
