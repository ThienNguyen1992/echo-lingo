import assert from 'node:assert/strict';
import { test } from 'node:test';

import { addAttempt, emptyAttempts, stepIndex, toRecord } from './attempts.ts';

const scored = (overall, quality = 'ok') => ({ quality, overall });

test('attempts are listed oldest first and numbered 1, 2, 3', () => {
  let list = emptyAttempts();
  list = addAttempt(list, 'th-sounds-01', scored(72));
  list = addAttempt(list, 'th-sounds-02', scored(85, 'warning'));
  list = addAttempt(list, 'th-sounds-01', scored(90));
  assert.deepEqual(
    list.map((a) => [a.number, a.sentenceId, a.overall, a.quality]),
    [
      [1, 'th-sounds-01', 72, 'ok'],
      [2, 'th-sounds-02', 85, 'warning'],
      [3, 'th-sounds-01', 90, 'ok'],
    ],
  );
});

test('trying the same sentence again keeps the earlier attempt', () => {
  const first = addAttempt(emptyAttempts(), 'th-sounds-01', scored(60));
  const again = addAttempt(first, 'th-sounds-01', scored(75));
  assert.equal(again.length, 2);
  assert.equal(again[0].overall, 60);
  assert.equal(first.length, 1); // the old list is not changed
});

test('an unusable recording has no score and is not listed', () => {
  const list = addAttempt(emptyAttempts(), 'th-sounds-01', { quality: 'unusable', overall: null });
  assert.deepEqual(list, []);
  assert.equal(toRecord([], 'x', { quality: 'ok', overall: null }), null);
});

test('a new visit starts with an empty list, whatever happened before', () => {
  addAttempt(emptyAttempts(), 'th-sounds-01', scored(80));
  assert.deepEqual(emptyAttempts(), []);
  assert.notEqual(emptyAttempts(), emptyAttempts()); // never a shared list
});

test('previous and next stay inside the group', () => {
  assert.equal(stepIndex(0, -1, 6), 0);
  assert.equal(stepIndex(5, 1, 6), 5);
  assert.equal(stepIndex(2, 1, 6), 3);
  assert.equal(stepIndex(2, -1, 6), 1);
  assert.equal(stepIndex(0, 1, 0), 0);
});
