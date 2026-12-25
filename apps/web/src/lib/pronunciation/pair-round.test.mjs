import assert from 'node:assert/strict';
import { test } from 'node:test';

import { choose, isRight, nextTurn, pickTurn, startRound } from './pair-round.ts';

const PAIRS = ['p1', 'p2', 'p3'].map((id) => ({ id }));
const sequence = (...values) => {
  let i = 0;
  return () => values[i++ % values.length];
};

test('the played word is picked at random: a below one half, b from one half', () => {
  assert.equal(pickTurn(PAIRS, null, sequence(0, 0.1))?.played, 'a');
  assert.equal(pickTurn(PAIRS, null, sequence(0, 0.5))?.played, 'b');
  assert.equal(pickTurn(PAIRS, null, sequence(0, 0.99))?.played, 'b');
});

test('over many turns both words get played', () => {
  const seen = new Set();
  for (let i = 0; i < 60; i += 1) seen.add(pickTurn(PAIRS, null)?.played);
  assert.deepEqual([...seen].sort(), ['a', 'b']);
});

test('the same pair never comes twice in a row when the group has several', () => {
  let previous = null;
  for (let i = 0; i < 300; i += 1) {
    const turn = pickTurn(PAIRS, previous);
    assert.notEqual(turn.pair.id, previous);
    previous = turn.pair.id;
  }
});

test('every other pair stays reachable after one is excluded', () => {
  const seen = new Set();
  for (let i = 0; i < 300; i += 1) seen.add(pickTurn(PAIRS, 'p2').pair.id);
  assert.deepEqual([...seen].sort(), ['p1', 'p3']);
});

test('a group with one pair repeats it, and one with none has no turn', () => {
  assert.equal(pickTurn([{ id: 'only' }], 'only')?.pair.id, 'only');
  assert.equal(pickTurn([], null), null);
  assert.equal(startRound([]), null);
});

test('a right answer is counted, a wrong one is not, and the turn records the choice', () => {
  const round = { turn: { pair: PAIRS[0], played: 'a', answered: null }, answered: 0, right: 0 };
  const right = choose(round, 'a');
  assert.deepEqual([right.answered, right.right, right.turn.answered], [1, 1, 'a']);
  assert.equal(isRight(right.turn), true);
  const wrong = choose(round, 'b');
  assert.deepEqual([wrong.answered, wrong.right, wrong.turn.answered], [1, 0, 'b']);
  assert.equal(isRight(wrong.turn), false);
  assert.equal(round.turn.answered, null); // the old round is not changed
});

test('a second tap on the same turn changes nothing', () => {
  const once = choose(
    { turn: { pair: PAIRS[0], played: 'b', answered: null }, answered: 0, right: 0 },
    'a',
  );
  assert.equal(choose(once, 'b'), once);
});

test('the count carries over to the next pair, which is a different one', () => {
  let round = startRound(PAIRS, sequence(0, 0.1));
  round = choose(round, round.turn.played);
  const before = round.turn.pair.id;
  round = nextTurn(round, PAIRS);
  assert.notEqual(round.turn.pair.id, before);
  assert.equal(round.turn.answered, null);
  assert.deepEqual([round.answered, round.right], [1, 1]);
});

test('a fresh round starts from zero: nothing is kept between visits', () => {
  const first = choose(startRound(PAIRS), 'a');
  const second = startRound(PAIRS);
  assert.deepEqual([first.answered, second.answered, second.right], [1, 0, 0]);
});
