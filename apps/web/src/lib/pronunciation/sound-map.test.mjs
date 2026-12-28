import assert from 'node:assert/strict';
import { test } from 'node:test';

import { drillSounds, pickDrill } from './drill.ts';
import { soundLevel, weakestSounds } from './sound-stats.ts';

const stat = (phone, correct, total) => ({ phone, correct, total, confusions: [] });

test('a level needs five attempts, then follows the share said right', () => {
  assert.equal(soundLevel(undefined), 'unknown');
  assert.equal(soundLevel(stat('s', 4, 4)), 'unknown');
  assert.equal(soundLevel(stat('s', 2, 5)), 'practise');
  assert.equal(soundLevel(stat('s', 3, 5)), 'fair');
  assert.equal(soundLevel(stat('s', 16, 20)), 'fair');
  assert.equal(soundLevel(stat('s', 17, 20)), 'good');
});

test('the weakest sounds come worst first, without good or barely tried ones', () => {
  const stats = [stat('a', 4, 10), stat('b', 1, 10), stat('c', 10, 10), stat('d', 0, 4)];
  assert.deepEqual(weakestSounds([...stats, stat('e', 7, 10), stat('f', 8, 10)]), ['b', 'a', 'e']);
  assert.deepEqual(weakestSounds([stat('c', 10, 10)]), []);
});

test('the sounds of the address are cleaned', () => {
  assert.deepEqual(drillSounds('θ, ð,θ,,toolong'), ['θ', 'ð']);
  assert.deepEqual(drillSounds(undefined), []);
  assert.deepEqual(drillSounds(['θ', 'ð']), []);
});

test('a drill takes turns, the sentence that says a sound most first', () => {
  const sentence = (id, phones) => ({ id, phones: [...phones] });
  const all = [sentence(1, 't'), sentence(2, 'ttt'), sentence(3, 'z'), sentence(4, 'tt')];
  const ids = (sounds, limit) => pickDrill(all, sounds, limit).map((s) => s.id);
  assert.deepEqual(ids(['t', 'z']), [2, 3, 4, 1]);
  assert.deepEqual(ids(['t', 'z'], 2), [2, 3]);
  assert.deepEqual(ids(['q']), []);
});
