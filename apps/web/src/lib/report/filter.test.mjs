import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { countCorrectionsByType, filterCorrections } from './filter.ts';

const SAMPLE = [
  {
    original: 'I go yesterday',
    corrected: 'I went yesterday',
    explanationVi: 'Quá khứ đơn',
    type: 'grammar',
  },
  {
    original: 'make a party',
    corrected: 'throw a party',
    explanationVi: 'Collocation tự nhiên',
    type: 'wording',
  },
  {
    original: 'I eat lunch',
    corrected: 'I ate lunch',
    explanationVi: 'Chia động từ',
    type: 'grammar',
  },
  { original: 'sink vs think', corrected: 'think', explanationVi: 'Âm /θ/', type: 'pronunciation' },
];

describe('filterCorrections and countCorrectionsByType', () => {
  it('returns all corrections when filter is "all"', () => {
    const out = filterCorrections(SAMPLE, 'all');
    assert.equal(out.length, 4);
    assert.notEqual(out, SAMPLE);
  });

  it('filters corrections by mistake type without mutating input', () => {
    assert.equal(filterCorrections(SAMPLE, 'grammar').length, 2);
    assert.equal(filterCorrections(SAMPLE, 'wording').length, 1);
    assert.equal(filterCorrections(SAMPLE, 'pronunciation').length, 1);
    assert.equal(filterCorrections([], 'grammar').length, 0);
  });

  it('counts total and per-type corrections accurately', () => {
    assert.deepEqual(countCorrectionsByType(SAMPLE), {
      all: 4,
      grammar: 2,
      wording: 1,
      pronunciation: 1,
    });
  });
});
