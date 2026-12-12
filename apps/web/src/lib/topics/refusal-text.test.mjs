import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { limitReachedText, refusalText } from './refusal-text.ts';

// T057 (feature 005, US3): Vietnamese refusal and limit texts.

const REASONS = ['sexual', 'violence', 'self_harm', 'hate', 'illegal', 'not_a_situation'];

describe('refusalText', () => {
  it('returns a distinct polite Vietnamese message for each TopicRefusal', () => {
    const texts = REASONS.map((reason) => refusalText(reason));
    for (const text of texts) {
      assert.ok(text.length > 10);
      assert.doesNotMatch(text, /[A-Z_]{4,}/);
    }
    assert.equal(new Set(texts).size, REASONS.length);
  });

  it('falls back cleanly for an unknown reason', () => {
    assert.match(refusalText('other'), /chủ đề/i);
  });
});

describe('limitReachedText', () => {
  it('tells the learner when they can create more topics in Vietnamese', () => {
    assert.match(limitReachedText(45), /45 giây/);
    assert.match(limitReachedText(300), /5 phút/);
    assert.match(limitReachedText(3600), /1 giờ/);
  });
});
