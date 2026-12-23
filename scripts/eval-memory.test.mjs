import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import {
  chooseThreshold,
  mainWords,
  rankByMeaning,
  rankByWords,
  score,
  sharesMainWord,
} from './eval-memory-lib.mjs';

// T007 (feature 016): the pure functions of the search measurement, and the shape of the question set.

const ITEMS = [
  { id: 'cat', text: 'Has a cat called Miu.' },
  { id: 'exam', text: 'Has an exam in June.' },
  { id: 'cook', text: 'Is learning to cook.' },
];

describe('keyword search', () => {
  it('ignores common words and simple endings', () => {
    assert.deepEqual(mainWords('My cats are sleeping.'), ['cat', 'sleep']);
    assert.equal(sharesMainWord('Two dogs', 'I have a dog'), true);
    assert.equal(sharesMainWord('I have two dogs', 'I have a cat'), false);
  });

  it('puts the item with the rarer shared words first and returns nothing without a shared word', () => {
    assert.deepEqual(
      rankByWords(ITEMS, 'My cats and my exam in June').map((r) => r.id),
      ['exam', 'cat'],
    );
    assert.deepEqual(rankByWords(ITEMS, 'It rained'), []);
  });
});

it('meaning search ranks by the dot product', () => {
  const vectors = [
    [1, 0],
    [0.6, 0.8],
    [0, 1],
  ];
  assert.deepEqual(
    rankByMeaning(ITEMS, vectors, [0, 1]).map((r) => r.id),
    ['cook', 'exam'],
  );
});

describe('score and threshold', () => {
  const questions = [{ right: 'cat' }, { right: 'exam' }, { right: null }, { right: null }];
  const ranked = [
    [{ id: 'cat', score: 0.9 }],
    [
      { id: 'cook', score: 0.7 },
      { id: 'exam', score: 0.6 },
    ],
    [{ id: 'cat', score: 0.3 }],
    [],
  ];

  it('counts the first 3, the first and the empty answers', () => {
    assert.deepEqual(score(questions, ranked), { top3: 1, top1: 0.5, empty: 0.5, misses: [2] });
    assert.deepEqual(score(questions, ranked, 0.65), {
      top3: 0.5,
      top1: 0.5,
      empty: 1,
      misses: [1],
    });
  });

  it('chooses a threshold between the wrong and the right answers', () => {
    const threshold = chooseThreshold(questions, ranked);
    assert.ok(threshold > 0.3 && threshold <= 0.6, String(threshold));
  });
});

describe('the question set (FR-025, SC-001, SC-002)', () => {
  const set = JSON.parse(
    readFileSync('apps/conversation-svc/test/fixtures/memory-questions.json', 'utf8'),
  );
  const text = (entry) => entry.text ?? entry.explanationVi;

  for (const kind of ['memories', 'mistakes']) {
    it(`${kind}: enough questions, known answers, a third without a shared main word`, () => {
      const { tuning, test } = set[kind];
      const answerable = test.questions.filter((q) => q.right !== null);
      assert.equal(tuning.questions.length, 20);
      assert.equal(answerable.length, 30);
      assert.equal(test.questions.length - answerable.length, 10);
      for (const part of [tuning, test]) {
        const ids = part.items.map((item) => item.id);
        assert.equal(new Set(ids).size, ids.length);
        for (const q of part.questions) assert.ok(q.right === null || ids.includes(q.right));
      }
      const hard = answerable.filter(
        (q) => !sharesMainWord(text(q), text(test.items.find((item) => item.id === q.right))),
      );
      assert.ok(hard.length >= 10, `${hard.length} without a shared main word`);
      const all = [...tuning.questions, ...test.questions].map(text);
      assert.equal(new Set(all).size, all.length);
    });
  }

  it('asks about the same category with another problem (US3 scenario 3)', () => {
    const { items, questions } = set.mistakes.test;
    const categories = new Set(items.map((item) => item.category));
    const others = questions.filter((q) => q.right === null && categories.has(q.category));
    assert.ok(others.length >= 5);
  });
});
