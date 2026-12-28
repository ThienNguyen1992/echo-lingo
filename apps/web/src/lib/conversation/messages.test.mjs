// T051: Vietnamese texts for every error code the conversation can receive.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  conversationErrorText,
  endedSummary,
  formatDuration,
  segmentBySentences,
  sessionLabel,
  STOPPED_LABEL,
} from './messages.ts';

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
    assert.equal(
      endedSummary(342, 3, { used: 5, total: 8 }),
      'Cuộc trò chuyện đã kết thúc · 5 phút 42 giây · 3 lượt · 5/8 từ mục tiêu',
    );
  });
});

describe('segmentBySentences (T055)', () => {
  const reply = 'Nice to meet you! What do you like to do on weekends?';

  it('marks each spoken sentence and keeps the text between them', () => {
    assert.deepEqual(
      segmentBySentences(reply, ['Nice to meet you!', 'What do you like to do on weekends?']),
      [
        { text: 'Nice to meet you!', index: 0 },
        { text: ' ', index: null },
        { text: 'What do you like to do on weekends?', index: 1 },
      ],
    );
  });

  it('leaves the part still being written as plain text', () => {
    assert.deepEqual(segmentBySentences('Nice to meet you! What do', ['Nice to meet you!']), [
      { text: 'Nice to meet you!', index: 0 },
      { text: ' What do', index: null },
    ]);
  });

  it('finds a sentence whose spaces were joined differently from the text', () => {
    assert.deepEqual(segmentBySentences('Oh!\nThat is great.', ['Oh! That is great.']), [
      { text: 'Oh!\nThat is great.', index: 0 },
    ]);
  });

  it('treats text marks literally and stops at a sentence it cannot find', () => {
    assert.deepEqual(segmentBySentences('Is it 3.5 (or 4)?', ['Is it 3.5 (or 4)?']), [
      { text: 'Is it 3.5 (or 4)?', index: 0 },
    ]);
    assert.deepEqual(segmentBySentences('Hello there.', ['Something else.']), [
      { text: 'Hello there.', index: null },
    ]);
  });

  it('returns the whole text when there are no sentences yet', () => {
    assert.deepEqual(segmentBySentences('Hello', []), [{ text: 'Hello', index: null }]);
    assert.deepEqual(segmentBySentences('', []), []);
  });
});

describe('sessionLabel (T066)', () => {
  it('labels free, library, and own conversations', () => {
    assert.equal(
      sessionLabel({ mode: 'free', topicTitle: null, topicKind: null }),
      'Trò chuyện tự do',
    );
    assert.equal(
      sessionLabel({ mode: 'topic', topicTitle: 'Ordering food', topicKind: 'library' }),
      'Chủ đề: Ordering food',
    );
    assert.equal(
      sessionLabel({ mode: 'custom', topicTitle: 'Returning a phone', topicKind: 'own' }),
      'Chủ đề của tôi: Returning a phone',
    );
  });

  it('infers kind from mode when topicKind is missing and falls back to MODE_LABEL when title is empty', () => {
    assert.equal(
      sessionLabel({ mode: 'topic', topicTitle: 'At the hotel' }),
      'Chủ đề: At the hotel',
    );
    assert.equal(
      sessionLabel({ mode: 'custom', topicTitle: 'My interview' }),
      'Chủ đề của tôi: My interview',
    );
    assert.equal(sessionLabel({ mode: 'topic', topicTitle: null }), 'Chủ đề có sẵn');
    assert.equal(sessionLabel({ mode: 'image', topicTitle: null }), 'Nói về bức ảnh');
    assert.equal(sessionLabel({ mode: 'custom', topicTitle: '   ' }), 'Chủ đề của tôi');
  });
});
