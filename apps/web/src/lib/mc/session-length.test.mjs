// T020 (feature 009): the chosen length is kept on this device; anything else falls back to 10.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  isSessionLength,
  readSessionLength,
  SESSION_LENGTH_KEY,
  writeSessionLength,
} from './session-length.ts';

const memory = (initial = {}) => {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = String(value);
    },
  };
};

describe('session length setting', () => {
  it('uses the key echo.sessionLength and 10 minutes by default', () => {
    assert.equal(SESSION_LENGTH_KEY, 'echo.sessionLength');
    assert.equal(readSessionLength(memory()), 10);
    assert.equal(readSessionLength(undefined), 10);
  });

  it('remembers 5, 10, 15 and 20', () => {
    const storage = memory();
    for (const length of [5, 15, 20, 10]) {
      writeSessionLength(storage, length);
      assert.equal(storage.data[SESSION_LENGTH_KEY], String(length));
      assert.equal(readSessionLength(storage), length);
    }
  });

  it('ignores a stored value that is not an allowed length', () => {
    for (const bad of ['7', '0', '-5', 'abc', '', '10.5', '15 ']) {
      assert.equal(readSessionLength(memory({ [SESSION_LENGTH_KEY]: bad })), 10, bad);
    }
    assert.equal(isSessionLength(5), true);
    assert.equal(isSessionLength(25), false);
  });

  it('keeps working when storage is blocked', () => {
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    assert.equal(readSessionLength(blocked), 10);
    assert.doesNotThrow(() => writeSessionLength(blocked, 5));
  });
});
