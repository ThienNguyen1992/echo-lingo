import assert from 'node:assert/strict';
import { test } from 'node:test';

import { purposeVi, secondsVi, summarize } from './ai-activity.ts';

const call = (model, ms, outcome = 'ok', fallback = false) => ({
  at: '2026-12-29T10:00:00.000Z',
  purpose: 'reply',
  model,
  fallback,
  outcome,
  ms,
});

test('one row per model, most used first; stopped calls do not count', () => {
  const calls = [
    call('gemini', 900),
    call('gemini', 60, 'rate_limited'),
    call('gemini', 100, 'stopped'),
    call('qwen', 3000, 'ok', true),
    call('qwen', 1000, 'ok', true),
    call('qwen', 2000, 'ok', true),
  ];
  assert.deepEqual(summarize(calls), [
    { model: 'qwen', fallback: true, calls: 3, answered: 3, medianMs: 2000, slowestMs: 3000 },
    { model: 'gemini', fallback: false, calls: 2, answered: 1, medianMs: 900, slowestMs: 900 },
  ]);
  assert.equal(summarize([call('gemini', 5, 'timeout')])[0].medianMs, null);
  assert.deepEqual(summarize([]), []);
});

test('texts', () => {
  assert.equal(secondsVi(840), '0,8 giây');
  assert.equal(secondsVi(null), '–');
  assert.equal(purposeVi('something_new'), 'something_new');
});
