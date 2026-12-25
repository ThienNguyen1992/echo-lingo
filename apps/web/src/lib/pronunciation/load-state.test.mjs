import assert from 'node:assert/strict';
import { test } from 'node:test';

import { loadState } from './load-state.ts';

const category = { id: 'th-sounds', nameVi: 'th' };
const sentence = { id: 'th-sounds-01', text: 'x', words: [] };
const idle = { isError: false, isSuccess: false };
const ok = (data) => ({ data, isError: false, isSuccess: true });

test('a group and its first sentence are ready', () => {
  const state = loadState('th-sounds', ok([category]), ok([sentence]));
  assert.deepEqual(state, { kind: 'ready', category, sentence });
});

test('while either list is loading the page waits', () => {
  assert.equal(loadState('th-sounds', idle, idle).kind, 'loading');
  assert.equal(loadState('th-sounds', ok([category]), idle).kind, 'loading');
});

test('an unknown group is "missing", whether the groups or the sentences say so', () => {
  assert.equal(loadState('nope', ok([category]), idle).kind, 'missing');
  assert.equal(
    loadState('nope', idle, { isError: true, isSuccess: false, errorStatus: 404 }).kind,
    'missing',
  );
});

test('any other failure is "failed", not "missing"', () => {
  const failed = { isError: true, isSuccess: false, errorStatus: 500 };
  assert.equal(loadState('th-sounds', ok([category]), failed).kind, 'failed');
  assert.equal(loadState('th-sounds', failed, idle).kind, 'failed');
});

test('a group with no sentences yet says so instead of waiting for ever', () => {
  assert.equal(loadState('th-sounds', ok([category]), ok([])).kind, 'empty');
});

test('the chosen sentence is shown, and the first one when the choice is out of range', () => {
  const second = { id: 'th-sounds-02', text: 'y', words: [] };
  const list = ok([sentence, second]);
  assert.equal(loadState('th-sounds', ok([category]), list, 1).sentence, second);
  assert.equal(loadState('th-sounds', ok([category]), list, 9).sentence, sentence);
});
