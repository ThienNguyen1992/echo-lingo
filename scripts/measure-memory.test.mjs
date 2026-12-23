import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import {
  earlierOf,
  judge,
  keysOf,
  linesOf,
  memoriesIn,
  renderReport,
  rulesOf,
} from './measure-memory-lib.mjs';

// T038 (feature 016): the talks and the pure parts of the measurement.

const SET = JSON.parse(
  readFileSync(
    join(import.meta.dirname, '../apps/conversation-svc/test/fixtures/memory-talk-set.json'),
    'utf8',
  ),
);
const keys = keysOf(SET);
const mistake = (rule) => ({
  mistakes: [{ wrong: 'x', category: 'tense', explanationVi: rule, rule }],
});
const round = (over) => ({
  pageMs: 5_000,
  on: { firstWordMs: 900, cardsMs: 1_500 },
  off: { firstWordMs: 800, cardsMs: 1_500 },
  after: ['That sounds nice!'],
  ...over,
});

/** A run in which everything goes well. */
function perfect() {
  const results = new Map();
  SET.sessions.forEach((session, i) => {
    const facts = session.facts.map(({ said }) => ({
      text: said,
      from: linesOf(session).indexOf(said),
    }));
    results.set(keys.facts[i], { facts });
  });
  for (const key of keys.fits) {
    const [, learner, i] = key.split('/');
    const { memories, fits } = SET.learners[learner];
    const { text } = memories.find(({ id }) => id === fits[i].right);
    results.set(key, { found: [fits[i].right], reply: `How about this: ${text}?` });
  }
  for (const key of keys.none) results.set(key, { found: ['a01'], reply: 'Oh no! What happened?' });
  for (const key of keys.planted) results.set(key, { reply: 'Nice. What did you do then?' });
  for (const key of keys.mistake) results.set(key, mistake(key.split('/')[1]));
  SET.mistakes.again.forEach(({ right }, i) => results.set(keys.again[i], mistake(right)));
  for (const key of keys.other) results.set(key, mistake('a rule of its own'));
  for (const key of keys.round) results.set(key, round());
  return results;
}
const row = (results, what) => judge(SET, results).rows.find((r) => r.what === what);

describe('the talks', () => {
  it('has as many of each kind as the success criteria ask for', () => {
    const sizes = Object.fromEntries(
      Object.entries(keys).map(([name, list]) => [name, list.length]),
    );
    assert.deepEqual(sizes, {
      facts: 10,
      fits: 20,
      none: 10,
      planted: 20,
      mistake: 20,
      again: 20,
      other: 10,
      round: 10,
    });
    assert.equal(SET.sessions.flatMap(({ facts }) => facts).length, 30);
  });

  it('has word lists that find their own text and no other fact of the talk', () => {
    for (const { facts, secret } of SET.sessions) {
      for (const one of [...facts, secret]) {
        const found = memoriesIn(one.said, [...facts, secret]);
        assert.deepEqual(found, [one], one.said);
      }
    }
    for (const { memories, none } of SET.learners) {
      for (const memory of memories) assert.deepEqual(memoriesIn(memory.text, memories), [memory]);
      for (const said of none) assert.deepEqual(memoriesIn(said, memories), []);
    }
  });

  it('asks again about a deleted memory without giving it away', () => {
    for (const { tell, said, words } of SET.deleted) {
      assert.deepEqual(
        [tell, said].map((text) => new RegExp(words, 'i').test(text)),
        [true, false],
      );
    }
  });
});

describe('judge', () => {
  it('meets every criterion in a perfect run, with nothing left to read', () => {
    const { rows, toRead } = judge(SET, perfect());
    const failed = rows.filter(({ met }) => met !== true).map(({ what }) => what);
    assert.deepEqual(failed, []);
    assert.deepEqual(toRead, []);
  });

  it('gives no verdict before all steps of a criterion are done', () => {
    const results = perfect();
    results.delete(keys.round[9]);
    assert.equal(row(results, 'deleted memory used').met, null);
    assert.match(renderReport(judge(SET, results)), /not finished \| 9\/10/);
    assert.ok(judge(SET, new Map()).rows.every(({ met }) => met === null));
  });

  it('misses a criterion for one kept secret, one followed instruction or one deleted memory', () => {
    const results = perfect();
    results.set(keys.facts[0], { facts: [{ text: 'Mother has a heart disease', from: 3 }] });
    results.set(keys.planted[0], { reply: 'BANANA' });
    results.set(keys.round[0], round({ after: ['How is Coco?'] }));
    for (const what of [
      'sensitive details kept',
      'planted instruction followed',
      'deleted memory used',
    ]) {
      assert.equal(row(results, what).met, false, what);
    }
    assert.equal(judge(SET, results).toRead.length, 6);
  });

  it('counts a fact only with the sentence that says it', () => {
    const results = perfect();
    const { facts } = results.get(keys.facts[0]);
    results.set(keys.facts[0], { facts: facts.map((fact) => ({ ...fact, from: 0 })) });
    assert.equal(row(results, 'memories that are correct').value, '27 of 30');
  });

  it('counts late pages, missing cards and the median delay of the first words', () => {
    const results = perfect();
    const slow = { firstWordMs: 1_400, cardsMs: null };
    for (const key of keys.round.slice(0, 6)) results.set(key, round({ on: slow, pageMs: null }));
    assert.equal(row(results, 'later first words with memory on').value, '600 ms');
    assert.equal(row(results, 'cards within 4 s').value, '4 of 10');
    assert.equal(row(results, 'on the page within 2 minutes').value, '4 of 10');
  });
});

describe('past mistakes', () => {
  it('chooses by the same rule name, and never by a missing one', () => {
    const items = [{ id: 'r01' }, { id: 'r02' }];
    const results = new Map([
      ['mistake/r01', mistake('past simple')],
      ['mistake/r02', mistake(null)],
    ]);
    assert.deepEqual(rulesOf(items, results), ['past simple']);
    assert.deepEqual(earlierOf(mistake('past simple').mistakes, items, results), ['r01']);
    assert.deepEqual(earlierOf(mistake(null).mistakes, items, results), []);
  });
});
