import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  assessErrorMessage,
  CUSTOM_DIFFERENT_SENTENCE,
  CUSTOM_PRACTICE_PLACEHOLDER,
  CUSTOM_PRACTICE_TITLE,
  customScoreLine,
  micProblemMessage,
  PHONE_MARK,
  phoneAriaLabel,
  soundText,
  splitEmphasis,
  RATING_INFO,
  SCORE_PARTS,
  scoreLabel,
  unusableAdvice,
  wordAriaLabel,
} from './labels.ts';

test('a score is Good from 80, Fair from 60, otherwise needs work', () => {
  assert.deepEqual(scoreLabel(100), { label: 'Tốt', tone: 'good' });
  assert.deepEqual(scoreLabel(80), { label: 'Tốt', tone: 'good' });
  assert.deepEqual(scoreLabel(79), { label: 'Khá', tone: 'fair' });
  assert.deepEqual(scoreLabel(60), { label: 'Khá', tone: 'fair' });
  assert.deepEqual(scoreLabel(59), { label: 'Cần cải thiện', tone: 'low' });
  assert.deepEqual(scoreLabel(0), { label: 'Cần cải thiện', tone: 'low' });
});

test('every rating has a text, an icon and a chip style, and no two look the same', () => {
  const ratings = ['good', 'understandable', 'wrong', 'missing'];
  for (const rating of ratings) {
    const info = RATING_INFO[rating];
    assert.ok(info.label.length > 0 && info.icon && info.chip);
  }
  assert.equal(new Set(ratings.map((r) => RATING_INFO[r].icon)).size, 4, 'icons differ');
  assert.equal(new Set(ratings.map((r) => RATING_INFO[r].chip)).size, 4, 'chips differ');
  // Colour is not the only signal: the border style differs between ratings.
  assert.match(RATING_INFO.understandable.chip, /border-dashed/);
  assert.match(RATING_INFO.missing.chip, /border-dotted/);
  assert.match(RATING_INFO.wrong.chip, /border-2/);
});

test('a word button names the word, the rating in words and the score', () => {
  assert.equal(wordAriaLabel('think', 'wrong', 10), 'think, Cần sửa, 10 điểm');
  assert.equal(wordAriaLabel('path', 'good', 95), 'path, Phát âm tốt, 95 điểm');
});

test('the three parts of a score are accuracy, fluency and prosody with plain hints', () => {
  assert.deepEqual(
    SCORE_PARTS.map((p) => p.key),
    ['accuracy', 'fluency', 'prosody'],
  );
  assert.ok(SCORE_PARTS.every((p) => p.label && p.hint));
});

test('advice for an unusable recording follows the first reason it knows', () => {
  assert.match(unusableAdvice(['silent']), /Không nghe thấy tiếng nói/);
  assert.match(unusableAdvice(['too_short']), /quá ngắn/);
  assert.match(unusableAdvice(['mismatch']), /câu khác/);
  assert.match(unusableAdvice(['strange', 'silent']), /Không nghe thấy/);
  assert.match(unusableAdvice([]), /ghi âm lại/);
});

test('scoring errors are explained in words the learner can act on', () => {
  assert.match(assessErrorMessage(503, 'ASSESS_BUSY'), /đang bận/);
  assert.match(assessErrorMessage(503, 'UPSTREAM_UNAVAILABLE'), /chưa sẵn sàng/);
  assert.match(assessErrorMessage(504, 'UPSTREAM_TIMEOUT'), /quá lâu/);
  assert.match(assessErrorMessage(429), /hơi nhanh/);
  assert.match(assessErrorMessage(413, 'AUDIO_TOO_LARGE'), /10 MB/);
  assert.match(
    assessErrorMessage(400, 'AUDIO_INVALID', 'The recording is longer than 30 seconds'),
    /30 giây/,
  );
  assert.match(assessErrorMessage(400, 'AUDIO_INVALID', 'The recording is empty'), /ghi âm lại/);
  assert.match(assessErrorMessage(0), /Không kết nối/);
  assert.match(assessErrorMessage(500), /Chưa chấm được/);
});

test('a refused microphone says how to allow it', () => {
  assert.match(micProblemMessage('denied'), /ổ khóa/);
  assert.match(micProblemMessage('no-device'), /Không tìm thấy micro/);
  assert.doesNotMatch(micProblemMessage('denied'), /gõ tin nhắn/, 'no chat advice on this page');
});

test('every state of a sound has its own mark and word, so wrong sounds do not rely on colour', () => {
  const marks = Object.values(PHONE_MARK);
  assert.equal(new Set(marks.map((m) => m.symbol)).size, 4);
  assert.equal(new Set(marks.map((m) => m.label)).size, 4);
  assert.equal(PHONE_MARK.wrong.label, 'sai');
});

test('a sound that is not there shows a dash instead of empty slashes', () => {
  assert.equal(soundText('θ'), '/θ/');
  assert.equal(soundText(null), '—');
  assert.equal(soundText(''), '—');
});

test('a sound row reads out the expected sound, what was said and the result', () => {
  assert.equal(phoneAriaLabel('θ', 't', 'wrong'), 'Âm chuẩn /θ/, bạn đọc /t/: sai');
  assert.equal(phoneAriaLabel('t', null, 'missing'), 'Âm chuẩn /t/, bạn đọc —: thiếu');
});

test('a tip shows its emphasised words without the asterisks', () => {
  assert.deepEqual(splitEmphasis('Từ *think*: /θ/ nghe như /t/. Từ *this*: ok.'), [
    { text: 'Từ ', em: false },
    { text: 'think', em: true },
    { text: ': /θ/ nghe như /t/. Từ ', em: false },
    { text: 'this', em: true },
    { text: ': ok.', em: false },
  ]);
  assert.deepEqual(splitEmphasis('Không có từ nhấn.'), [{ text: 'Không có từ nhấn.', em: false }]);
  assert.deepEqual(splitEmphasis(''), []);
});

test('a text that cannot be scored is not blamed on the recording', () => {
  assert.match(assessErrorMessage(400, 'TEXT_INVALID'), /tiếng Anh/);
});

test('custom sentence practice labels have Vietnamese diacritics and format the score line', () => {
  assert.equal(CUSTOM_PRACTICE_TITLE, 'Luyện câu của bạn');
  assert.equal(CUSTOM_PRACTICE_PLACEHOLDER, 'Gõ một từ hoặc câu tiếng Anh');
  assert.match(CUSTOM_DIFFERENT_SENTENCE, /câu khác/);
  assert.equal(customScoreLine(72, 'Khá'), 'Điểm phát âm: 72/100 (Khá)');
});
