import assert from 'node:assert/strict';
import { test } from 'node:test';

import { playInOrder } from './ab-sequence.ts';

const abort = () => Object.assign(new Error('stopped'), { name: 'AbortError' });

test('plays the clips in the order given and reports each step', async () => {
  const played = [];
  const steps = [];
  const end = await playInOrder(
    ['model', 'mine', 'model'],
    async (url) => void played.push(url),
    new AbortController().signal,
    (i) => steps.push(i),
  );
  assert.equal(end, 'done');
  assert.deepEqual(played, ['model', 'mine', 'model']);
  assert.deepEqual(steps, [0, 1, 2]);
});

test('stopping in the middle plays nothing more', async () => {
  const controller = new AbortController();
  const played = [];
  const end = await playInOrder(
    ['a', 'b', 'c'],
    async (url, signal) => {
      played.push(url);
      if (url === 'b') {
        controller.abort();
        throw abort();
      }
      assert.equal(signal.aborted, false);
    },
    controller.signal,
  );
  assert.equal(end, 'stopped');
  assert.deepEqual(played, ['a', 'b']);
});

test('stopping before the start plays nothing', async () => {
  const controller = new AbortController();
  controller.abort();
  const played = [];
  const end = await playInOrder(['a'], async (url) => void played.push(url), controller.signal);
  assert.equal(end, 'stopped');
  assert.deepEqual(played, []);
});

test('a real failure is not mistaken for a stop', async () => {
  await assert.rejects(
    playInOrder(
      ['a'],
      async () => {
        throw new Error('decode failed');
      },
      new AbortController().signal,
    ),
    /decode failed/,
  );
});
