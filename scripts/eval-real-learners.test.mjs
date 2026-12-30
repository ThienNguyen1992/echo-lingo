import assert from 'node:assert/strict';
import { test } from 'node:test';

import { doubtFits, judge, pick, readBlock } from './eval-real-learners-lib.mjs';

// Written for this test, not taken from the corpus.
const BLOCK = `S She do n't likes teh milk and go home yesterday .
A 1 2|||R:VERB:SVA|||does|||REQUIRED|||-NONE-|||0
A 3 4|||R:VERB:FORM|||like|||REQUIRED|||-NONE-|||0
A 4 5|||R:SPELL|||the|||REQUIRED|||-NONE-|||0
A 7 8|||R:VERB:TENSE|||went|||REQUIRED|||-NONE-|||0`;
const RIGHT = `S We walked home together .\nA -1 -1|||noop|||-NONE-|||REQUIRED|||-NONE-|||0`;

const normalise = (text) => text.toLowerCase();
/** Word by word is enough here: no answer below changes the number of words. */
const changed = (before, after) =>
  before
    .split(' ')
    .flatMap((word, i) => (word === after.split(' ')[i] ? [] : [{ from: i, to: i + 1 }]));

test('spelling is repaired first and the spoken mistakes are kept', () => {
  const { sentence, accepted, single } = readBlock(BLOCK);
  assert.equal(sentence, "She don't likes the milk and go home yesterday.");
  assert.equal(single.length, 3);
  assert.ok(accepted.includes("She doesn't like the milk and go home yesterday."));
  assert.ok(accepted.includes("She doesn't like the milk and went home yesterday."));
});

test('a right sentence has no accepted correction; a vague or too short one is not used', () => {
  // Four words: one short of the limit.
  assert.equal(readBlock(RIGHT), null);
  const longer = readBlock(RIGHT.replace('home', 'home again'));
  assert.deepEqual([longer.accepted, longer.single], [[], []]);
  assert.equal(readBlock(BLOCK.replace('R:VERB:SVA', 'UNK')), null);
  assert.equal(readBlock('S Yes .\nA -1 -1|||noop|||-NONE-|||REQUIRED|||-NONE-|||0'), null);
});

test('a card is the same, at the same place, or somewhere else', () => {
  const item = readBlock(BLOCK);
  const says = (corrected) => judge(item, corrected, changed, normalise);
  assert.equal(says("She don't likes the milk and went home yesterday."), 'same');
  assert.equal(says("She don't likes the milk and walked home yesterday."), 'place');
  assert.equal(says("She don't likes the tea and go home yesterday."), 'other');
});

test('the same sentences are picked on every run, spread over the file', () => {
  const blocks = Array.from({ length: 10 }, (_, i) => RIGHT.replace('home', `home${i} again`));
  const picked = pick(blocks, 5, () => true).map(({ sentence }) => sentence.match(/\d/)[0]);
  assert.deepEqual(picked, ['0', '2', '4', '6', '8']);
  const others = pick(blocks, 5, () => true, 0.5).map(({ sentence }) => sentence.match(/\d/)[0]);
  assert.deepEqual(others, ['1', '3', '5', '7', '9']);
});

test('a doubt is right only at a place the annotator changed', () => {
  const item = readBlock(BLOCK);
  const fits = (words) => doubtFits(item, words, changed, normalise);
  assert.equal(fits('go home'), true);
  assert.equal(fits('the milk'), false);
  assert.equal(fits('not there'), false);
});
