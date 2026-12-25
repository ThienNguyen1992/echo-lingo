// T068 (feature 007, US5): Vietnamese status notes on picture cards carry no technical terms.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { IMAGE_MESSAGES } from './messages.ts';

describe('IMAGE_MESSAGES', () => {
  it('explains a photo that no longer loads in plain Vietnamese', () => {
    assert.equal(IMAGE_MESSAGES.brokenPhoto, 'Ảnh này không còn hiển thị được');
  });

  it('carries no technical terms', () => {
    for (const text of Object.values(IMAGE_MESSAGES)) {
      assert.doesNotMatch(text, /\b(http|404|500|error|fail|status|network|server|API|URL|img)\b/i);
    }
  });
});
