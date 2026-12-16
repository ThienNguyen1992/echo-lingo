// T049 (feature 006): the words of the video cards are Vietnamese and free of technical terms.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { playerTitle, VIDEO_COPY } from './copy.ts';

describe('VIDEO_COPY', () => {
  it('has a non-empty text for every label', () => {
    for (const [key, text] of Object.entries(VIDEO_COPY)) {
      assert.ok(text.trim().length > 0, key);
      assert.equal(text, text.trim(), key);
    }
  });

  it('keeps the words the cards have always used', () => {
    assert.equal(VIDEO_COPY.play, 'Phát');
    assert.equal(VIDEO_COPY.watchedDone, 'Đã xem xong');
    assert.equal(VIDEO_COPY.openOnYoutube, 'Mở trên YouTube');
    assert.equal(VIDEO_COPY.listLabel, 'Video gợi ý');
  });

  it('says a video cannot be played in plain words and points to the link', () => {
    assert.match(VIDEO_COPY.unplayable, /Không phát được/);
    assert.match(VIDEO_COPY.unplayable, /mở trên YouTube/);
    for (const technical of [
      /api/i,
      /quota/i,
      /error/i,
      /lỗi/i,
      /\b40\d\b/,
      /iframe/i,
      /script/i,
    ]) {
      assert.doesNotMatch(VIDEO_COPY.unplayable, technical);
    }
  });
});

describe('playerTitle', () => {
  it('names the frame after the video', () => {
    assert.equal(playerTitle('How pho is made'), 'Video: How pho is made');
  });
});
