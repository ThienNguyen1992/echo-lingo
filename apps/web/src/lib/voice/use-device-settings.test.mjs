// T079 (feature 004, US6): the subtitles setting is on by default, kept per device, hides only
// the partner's text.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  PARTNER_VOICE_KEY,
  readPartnerVoice,
  readSubtitles,
  showsText,
  SUBTITLES_KEY,
  writeSubtitles,
} from './device-settings.ts';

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

describe('subtitles setting', () => {
  it('is on by default and kept in localStorage under echo.subtitles', () => {
    assert.equal(SUBTITLES_KEY, 'echo.subtitles');
    const storage = memory();
    assert.equal(readSubtitles(storage), true);
    writeSubtitles(storage, false);
    assert.equal(storage.data['echo.subtitles'], 'off');
    assert.equal(readSubtitles(storage), false);
    writeSubtitles(storage, true);
    assert.equal(readSubtitles(storage), true);
  });

  it('survives a reload: a new reader of the same storage sees the choice', () => {
    const storage = memory();
    writeSubtitles(storage, false);
    assert.equal(readSubtitles(storage), false);
  });

  it('is independent of the partner voice switch', () => {
    const storage = memory();
    writeSubtitles(storage, false);
    assert.equal(readPartnerVoice(storage), true);
    assert.equal(PARTNER_VOICE_KEY in storage.data, false);
  });

  it('stays on when storage is missing or blocked', () => {
    assert.equal(readSubtitles(undefined), true);
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    assert.equal(readSubtitles(blocked), true);
    assert.doesNotThrow(() => writeSubtitles(blocked, false));
  });
});

describe('which text is shown', () => {
  it('hides only the partner text when subtitles are off', () => {
    assert.equal(showsText('partner', false), false);
    assert.equal(showsText('learner', false), true, 'own messages are always shown');
  });

  it('shows everything when subtitles are on', () => {
    assert.equal(showsText('partner', true), true);
    assert.equal(showsText('learner', true), true);
  });
});
