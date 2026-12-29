// T026 (feature 009, US3): kiểm tra avatarStateOf và biểu cảm theo câu đang nói.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { AVATAR_STATE_LABELS, avatarStateOf, moodOf } from './avatar-state.ts';

describe('avatarStateOf', () => {
  it('trả về listening khi đang ghi âm, kể cả khi ngắt lời lúc bạn AI đang nói', () => {
    assert.equal(avatarStateOf({ recording: true, replying: false, speaking: false }), 'listening');
    assert.equal(avatarStateOf({ recording: true, replying: true, speaking: true }), 'listening');
  });

  it('trả về speaking khi giọng bạn AI đang phát, kể cả khi chữ vẫn đang stream', () => {
    assert.equal(avatarStateOf({ recording: false, replying: true, speaking: true }), 'speaking');
    assert.equal(avatarStateOf({ recording: false, replying: false, speaking: true }), 'speaking');
  });

  it('trả về thinking khi đang chờ câu trả lời và chưa có câu nào phát', () => {
    assert.equal(avatarStateOf({ recording: false, replying: true, speaking: false }), 'thinking');
  });

  it('trả về idle khi không ghi âm, không chờ trả lời và không phát tiếng', () => {
    assert.equal(avatarStateOf({ recording: false, replying: false, speaking: false }), 'idle');
  });

  it('có đủ nhãn tiếng Việt cho 4 trạng thái', () => {
    assert.deepEqual(AVATAR_STATE_LABELS, {
      listening: 'Đang nghe',
      thinking: 'Đang nghĩ',
      speaking: 'Đang nói',
      idle: 'Sẵn sàng',
    });
  });
});

describe('moodOf', () => {
  const cases = {
    happy: [
      'Nice to meet you!',
      'Wow, that’s great!',
      'Congratulations on your new job!',
      "I'm so glad you told me that.",
      'Perfect!',
    ],
    sad: [
      "I'm so sorry to hear that.",
      'Oh no, what happened?',
      'That must be really hard for you.',
      'I’m really sorry about your grandmother, but it is great that you visited her.',
    ],
    surprised: [
      'Wow, you ran ten kilometres?',
      'Really? Tell me more.',
      'Oh, you went to the beach with your friends yesterday?',
    ],
    curious: ['What did you do yesterday?', 'Can you keep a secret?'],
    neutral: [
      undefined,
      '',
      'I really like the sea.',
      "Sorry, I didn't catch that.",
      "That's not great.",
      "It isn't exciting at all.",
      'We use the present perfect here.',
      'That is not hard to learn.',
    ],
  };
  for (const [mood, sentences] of Object.entries(cases)) {
    for (const sentence of sentences) {
      it(`${mood}: ${sentence}`, () => assert.equal(moodOf(sentence), mood));
    }
  }
});
