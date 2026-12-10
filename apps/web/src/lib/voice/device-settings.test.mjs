// T053 (feature 004, US2): the "partner voice" switch is on by default and remembered.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { PARTNER_VOICE_KEY, readPartnerVoice, writePartnerVoice } from './device-settings.ts';

const memory = (initial = {}) => {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
  };
};

describe('partner voice setting', () => {
  it('is on until the learner turns it off, using the key echo.partnerVoice', () => {
    assert.equal(PARTNER_VOICE_KEY, 'echo.partnerVoice');
    const storage = memory();
    assert.equal(readPartnerVoice(storage), true);
    writePartnerVoice(storage, false);
    assert.equal(storage.data['echo.partnerVoice'], 'off');
    assert.equal(readPartnerVoice(storage), false);
    writePartnerVoice(storage, true);
    assert.equal(readPartnerVoice(storage), true);
  });

  it('stays on when storage is missing or blocked', () => {
    assert.equal(readPartnerVoice(undefined), true);
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    assert.equal(readPartnerVoice(blocked), true);
    assert.doesNotThrow(() => writePartnerVoice(blocked, false));
  });
});
