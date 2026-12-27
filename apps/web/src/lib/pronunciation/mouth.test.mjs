import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { GROUP_SOUNDS, mouthPlan } from './mouth.ts';

const DATA = '../../../../pronunciation-svc/src/pronunciation_svc/practice/data/';
const read = (name) => JSON.parse(readFileSync(new URL(DATA + name, import.meta.url), 'utf8'));
const commands = (path) => path.replace(/[^A-Z]/g, '');

test('every sound of the sound chart and of a practice group can be drawn', () => {
  const symbols = read('sounds.json').map((sound) => sound.symbol);
  assert.ok(symbols.length >= 45);
  for (const symbol of [...symbols, ...Object.values(GROUP_SOUNDS).flat()]) {
    assert.ok(mouthPlan(symbol), symbol);
  }
  assert.equal(mouthPlan('?'), undefined);
});

test('the frames of a sound can be animated: same path commands, rising times from 0 to 1', () => {
  for (const { symbol } of read('sounds.json')) {
    const { still, frames } = mouthPlan(symbol);
    const times = frames.map(({ at }) => at);
    assert.equal(times[0], 0, symbol);
    assert.equal(times.at(-1), 1, symbol);
    assert.ok(
      times.every((at, i) => i === 0 || at > times[i - 1]),
      symbol,
    );
    for (const part of Object.keys(still)) {
      for (const { shape } of frames) {
        assert.equal(commands(shape[part]), commands(still[part]), `${symbol} ${part}`);
        assert.doesNotMatch(shape[part], /NaN|undefined/, `${symbol} ${part}`);
      }
    }
  }
});
