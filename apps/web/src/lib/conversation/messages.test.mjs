// T051: Vietnamese texts for every error code the conversation can receive.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { conversationErrorText, endedSummary, formatDuration, STOPPED_LABEL } from './messages.ts';

const CODES = [
  'SESSION_ENDED',
  'REPLY_IN_PROGRESS',
  'LLM_UNAVAILABLE',
  'LLM_RATE_LIMITED',
  'LLM_BLOCKED',
  'RATE_LIMITED',
  'UNAUTHENTICATED',
  'NOT_FOUND',
  'VALIDATION_FAILED',
  'UPSTREAM_TIMEOUT',
  'UPSTREAM_UNAVAILABLE',
];

describe('conversationErrorText', () => {
  it('has its own Vietnamese sentence for each known code', () => {
    const fallback = conversationErrorText('SOMETHING_NEW');
    const texts = CODES.map(conversationErrorText);
    for (const [index, text] of texts.entries()) {
      assert.notEqual(text, fallback, CODES[index]);
      assert.doesNotMatch(text, /[A-Z]{3,}_/, 'no raw code in the text');
    }
    assert.equal(new Set(texts).size, texts.length);
  });

  it('falls back to a general sentence for an unknown code', () => {
    assert.match(conversationErrorText('SOMETHING_NEW'), /Đã có lỗi/);
  });

  it('labels a stopped reply', () => {
    assert.equal(STOPPED_LABEL, 'Đã dừng');
  });
});

describe('formatDuration and endedSummary (T065)', () => {
  it('says the length in Vietnamese', () => {
    assert.equal(formatDuration(0), '0 giây');
    assert.equal(formatDuration(42), '42 giây');
    assert.equal(formatDuration(120), '2 phút');
    assert.equal(formatDuration(342), '5 phút 42 giây');
    assert.equal(formatDuration(3600), '1 giờ');
    assert.equal(formatDuration(3_780), '1 giờ 3 phút');
  });

  it('sums up an ended conversation', () => {
    assert.equal(endedSummary(342, 3), 'Cuộc trò chuyện đã kết thúc · 5 phút 42 giây · 3 lượt');
  });
});
