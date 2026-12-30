import assert from 'node:assert/strict';
import { test } from 'node:test';

import { checkLevel } from './eval-talks-lib.mjs';

test('every form has the level of its base word', () => {
  const easy = "He went home and ate two eggs. The biggest dogs weren't running, can't they sleep?";
  assert.deepEqual(checkLevel(easy, 'A1'), {
    words: 15,
    hard: [],
    unlisted: [],
    wordsPerSentence: 7.5,
  });
  assert.deepEqual(
    checkLevel('She tries nicer, happier babies and stopped making it.', 'A1').unlisted,
    [],
  );
});

test('words above the level are named once, none for C1', () => {
  assert.deepEqual(checkLevel('It was gloomy, so gloomy and thrilling.', 'A1').hard, [
    'gloomy',
    'thrilling',
  ]);
  assert.deepEqual(checkLevel('It was gloomy and thrilling.', 'C1').hard, []);
});

test('names, Vietnamese words and numbers do not count; unknown words are kept apart', () => {
  const { hard, unlisted } = checkLevel('In Hue I ate bánh with Marta in 2015. I love boba.', 'A1');
  assert.deepEqual({ hard, unlisted }, { hard: [], unlisted: ['boba'] });
  assert.equal(checkLevel('', 'A1').wordsPerSentence, 0);
});
