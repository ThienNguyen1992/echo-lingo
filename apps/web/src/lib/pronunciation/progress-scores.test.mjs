import assert from 'node:assert/strict';
import { test } from 'node:test';

import { latestScores } from './progress-scores.ts';

test('the latest overall score of each tried group, rounded', () => {
  const answer = {
    today: { day: '2026-12-15', attempts: 2, average: 70 },
    groups: [
      {
        category: 'th-sounds',
        overall: 71.6,
        accuracy: 70,
        fluency: 80,
        prosody: 60,
        scoredAt: 'x',
      },
      {
        category: 'final-consonants',
        overall: 90,
        accuracy: 1,
        fluency: 1,
        prosody: 1,
        scoredAt: 'x',
      },
    ],
  };
  assert.deepEqual(latestScores(answer), { 'th-sounds': 72, 'final-consonants': 90 });
});

test('a learner who tried nothing has no scores', () => {
  assert.deepEqual(latestScores({ today: { attempts: 0, average: null }, groups: [] }), {});
});

test('anything unexpected means no scores instead of an error', () => {
  for (const answer of [null, undefined, 5, 'x', {}, { groups: 'no' }, { groups: [null, 3] }]) {
    assert.deepEqual(latestScores(answer), {});
  }
  assert.deepEqual(latestScores({ groups: [{ category: 'a', overall: 'high' }] }), {});
  assert.deepEqual(latestScores({ groups: [{ category: 'a', overall: Number.NaN }] }), {});
});
