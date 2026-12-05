// T051: Vietnamese texts for every error code the conversation can receive.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { conversationErrorText, STOPPED_LABEL } from './messages.ts';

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
