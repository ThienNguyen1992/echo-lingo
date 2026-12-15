import assert from 'node:assert/strict';
import { test } from 'node:test';

import { computePeaks } from './peaks.ts';

test('the peak of each slice, scaled so the loudest bar is 1', () => {
  const samples = [0.1, -0.2, 0.05, 0.4, -0.8, 0.2];
  assert.deepEqual(computePeaks(samples, 3), [0.25, 0.5, 1]);
});

test('the sign does not matter', () => {
  assert.deepEqual(computePeaks([-0.5, 0.5], 2), [1, 1]);
});

test('silence stays flat instead of dividing by zero', () => {
  assert.deepEqual(computePeaks([0, 0, 0, 0], 2), [0, 0]);
});

test('no samples or no bars give nothing', () => {
  assert.deepEqual(computePeaks([], 4), []);
  assert.deepEqual(computePeaks([0.3], 0), []);
});

test('more bars than samples still gives one value per bar', () => {
  assert.equal(computePeaks([0.5, 1], 6).length, 6);
});
