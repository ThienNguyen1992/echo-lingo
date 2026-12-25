import assert from 'node:assert/strict';
import { test } from 'node:test';

import { isMeasurable, NOT_MEASURABLE, summarize, swing, toSemitones } from './pitch-summary.ts';

const line = (hzs) => hzs.map((hz, i) => ({ t: i / Math.max(1, hzs.length - 1), hz }));

test('each line is drawn in semitones around its own median, so a high and a low voice compare', () => {
  const low = toSemitones(line([100, 100, 200]));
  const high = toSemitones(line([300, 300, 600]));
  assert.deepEqual(
    low.map((p) => p.st),
    high.map((p) => p.st),
  );
  assert.equal(low[0].st, 0);
  assert.equal(low[2].st, 12); // an octave up
});

test('unvoiced frames stay gaps, never zero', () => {
  const rel = toSemitones(line([200, null, 200, 400]));
  assert.equal(rel[1].st, null);
  assert.equal(rel[0].t, 0);
});

test('a line with fewer than three voiced points cannot be measured', () => {
  assert.equal(isMeasurable(line([200, 210])), false);
  assert.equal(isMeasurable(line([200, null, null, 210])), false);
  assert.equal(isMeasurable(line([200, 210, 220])), true);
  assert.equal(isMeasurable(null), false);
  assert.equal(swing(line([200, 210])), null);
});

test('the swing is the highest minus the lowest, in semitones', () => {
  assert.equal(swing(line([100, 200, 100, 200])), 12);
  assert.equal(swing(line([150, 150, 150])), 0);
});

test('the summary says when the learner moves their voice less, more or about the same', () => {
  const model = line([100, 200, 100, 200]); // 12 semitones
  assert.match(summarize(line([100, 110, 100, 110]), model), /ít hơn bản mẫu/);
  assert.match(summarize(line([100, 400, 100, 400]), model), /nhiều hơn bản mẫu/);
  assert.match(summarize(line([100, 190, 100, 190]), model), /gần với bản mẫu/);
  assert.match(summarize(line([100, 110, 100, 110]), model), /nửa cung, bản mẫu 12/);
});

test('without a model line the summary only describes the learner', () => {
  assert.match(summarize(line([100, 200, 100, 200]), null), /khoảng 12 nửa cung/);
});

test('an unmeasurable learner line says so with advice', () => {
  assert.equal(summarize(line([null, null, 100]), line([100, 200, 100])), NOT_MEASURABLE);
  assert.equal(summarize([], null), NOT_MEASURABLE);
});
