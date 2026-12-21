// T026 (feature 009, US3): kiểm tra avatarStateOf, happyOf và đếm lỗi lượt gần nhất.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  AVATAR_STATE_LABELS,
  avatarStateOf,
  happyOf,
  lastTurnCorrectionCount,
} from './avatar-state.ts';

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

describe('happyOf', () => {
  it('vui ở bước nhận xét và kết thúc bất kể có thẻ sửa lỗi hay không', () => {
    assert.equal(happyOf({ stage: 'feedback', correctionCardsInLastTurn: 2 }), true);
    assert.equal(happyOf({ stage: 'closing', correctionCardsInLastTurn: null }), true);
  });

  it('vui khi lượt gần nhất không có thẻ sửa lỗi nào', () => {
    assert.equal(happyOf({ stage: 'main', correctionCardsInLastTurn: 0 }), true);
    assert.equal(happyOf({ stage: null, correctionCardsInLastTurn: 0 }), true);
  });

  it('không vui khi có lỗi hoặc người học chưa nói lượt nào ở bước thường', () => {
    assert.equal(happyOf({ stage: 'main', correctionCardsInLastTurn: 1 }), false);
    assert.equal(happyOf({ stage: 'greeting', correctionCardsInLastTurn: null }), false);
    assert.equal(happyOf({ stage: null, correctionCardsInLastTurn: undefined }), false);
  });
});

describe('lastTurnCorrectionCount', () => {
  it('trả về null khi chưa có tin nhắn của người học và đếm số thẻ ở lượt cuối', () => {
    assert.equal(lastTurnCorrectionCount([{ author: 'partner' }]), null);
    assert.equal(
      lastTurnCorrectionCount([
        { author: 'partner' },
        { author: 'learner', corrections: [{ id: '1' }] },
        { author: 'partner' },
        { author: 'learner', corrections: [] },
        { author: 'partner' },
      ]),
      0,
    );
  });
});
