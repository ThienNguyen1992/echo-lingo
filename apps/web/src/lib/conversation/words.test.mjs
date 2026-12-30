import assert from 'node:assert/strict';
import test from 'node:test';

import { tappableWords } from './words.ts';

const words = (text) =>
  tappableWords(text)
    .filter((piece) => piece.word)
    .map((piece) => piece.text);

test('only the English words can be tapped', () => {
  assert.deepEqual(words("Don't worry, it’s well-known! 3 cats' toys"), [
    "Don't",
    'worry',
    'it’s',
    'well-known',
    'cats',
    'toys',
  ]);
  assert.deepEqual(words('"Stingy" nghĩa là keo kiệt.'), ['Stingy', 'keo']);
  assert.deepEqual(words(''), []);
});

test('the pieces join back to the same text', () => {
  for (const text of ['  Hi, Sam!\n\nHow are you? ', 'Đà Nẵng is great – 10/10 😀', '...']) {
    assert.equal(
      tappableWords(text)
        .map((piece) => piece.text)
        .join(''),
      text,
    );
  }
});
