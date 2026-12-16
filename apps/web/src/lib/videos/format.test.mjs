// T030 (feature 006): the length label and the addresses built from a checked id.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { embedUrl, isVideoId, lengthLabel, watchUrl } from './format.ts';

describe('lengthLabel', () => {
  it('uses seconds under a minute', () => {
    assert.equal(lengthLabel(45), '45 giây');
    assert.equal(lengthLabel(0), '0 giây');
    assert.equal(lengthLabel(59.4), '59 giây');
  });

  it('uses minutes and seconds', () => {
    assert.equal(lengthLabel(60), '1 phút');
    assert.equal(lengthLabel(412), '6 phút 52 giây');
    assert.equal(lengthLabel(1200), '20 phút');
  });

  it('uses hours when long', () => {
    assert.equal(lengthLabel(3720), '1 giờ 2 phút');
    assert.equal(lengthLabel(3600), '1 giờ');
  });

  it('never goes below zero', () => {
    assert.equal(lengthLabel(-5), '0 giây');
  });
});

describe('video addresses', () => {
  it('builds both from a checked id', () => {
    assert.equal(watchUrl('dQw4w9WgXcQ'), 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    assert.match(
      embedUrl('dQw4w9WgXcQ') ?? '',
      /^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?/,
    );
  });

  it('refuses an id that is not made of the YouTube alphabet', () => {
    for (const bad of ['', 'a/b', 'a b', '../x', 'x?y=1', 'x'.repeat(33), '<script>', null, 7]) {
      assert.equal(isVideoId(bad), false);
      assert.equal(embedUrl(bad), null);
      assert.equal(watchUrl(bad), null);
    }
  });
});
