import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { unclearWords } from './spoken-check.ts';

const word = (index, text, rating, score) => ({
  index,
  text,
  rating,
  score,
  expected: `ipa-${text}`,
  phones: [],
});
const result = (over = {}) => ({
  quality: 'ok',
  matchesSentence: true,
  words: [
    word(0, 'I', 'good', 95),
    word(1, 'think', 'wrong', 20),
    word(2, 'so', 'understandable', 60),
  ],
  hints: [{ wordIndexes: [1], messageVi: 'Đặt lưỡi giữa hai răng.' }],
  ...over,
});

describe('unclearWords', () => {
  it('names only the words the engine is sure about, with their tip', () => {
    assert.deepEqual(unclearWords(result()), [
      { index: 1, text: 'think', ipa: 'ipa-think', tip: 'Đặt lưỡi giữa hai răng.' },
    ]);
  });

  it('keeps the three least clear words, in sentence order', () => {
    const words = [30, 5, 40, 10].map((score, i) => word(i, `w${i}`, 'wrong', score));
    const found = unclearWords(result({ words, hints: [] }));
    assert.deepEqual(
      found.map((w) => [w.text, w.tip]),
      [
        ['w0', null],
        ['w1', null],
        ['w3', null],
      ],
    );
  });

  it('does not trust the scorer about a soft last sound alone', () => {
    const has = (first) => ({
      ...word(0, 'has', 'wrong', 30),
      phones: [
        { expected: 'h', status: first },
        { expected: 'z', status: 'missing' },
      ],
    });
    assert.deepEqual(unclearWords(result({ words: [has('ok')], hints: [] })), []);
    assert.equal(unclearWords(result({ words: [has('missing')], hints: [] })).length, 1);
  });

  it('is empty when every word is fine', () => {
    assert.deepEqual(unclearWords(result({ words: [word(0, 'Hi', 'good', 90)] })), []);
  });

  it('says nothing about a noisy recording or another sentence', () => {
    for (const over of [
      { quality: 'warning' },
      { quality: 'unusable' },
      { matchesSentence: false },
    ]) {
      assert.equal(unclearWords(result(over)), null);
    }
  });
});
