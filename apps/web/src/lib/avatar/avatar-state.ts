/** Trạng thái hiển thị của nhân vật AI (FR-011). */
export type AvatarState = 'listening' | 'thinking' | 'speaking' | 'idle';

/** Nhãn tiếng Việt luôn hiển thị cho từng trạng thái của nhân vật. */
export const AVATAR_STATE_LABELS: Readonly<Record<AvatarState, string>> = {
  listening: 'Đang nghe',
  thinking: 'Đang nghĩ',
  speaking: 'Đang nói',
  idle: 'Sẵn sàng',
};

export interface AvatarStateInput {
  recording: boolean;
  replying: boolean;
  speaking: boolean;
}

/**
 * T026 (research R9): xác định trạng thái hiển thị của nhân vật từ ba cờ của phiên trò chuyện.
 * Người học bấm giữ nói (kể cả khi ngắt lời) luôn chuyển ngay sang listening.
 */
export function avatarStateOf({ recording, replying, speaking }: AvatarStateInput): AvatarState {
  if (recording) return 'listening';
  if (speaking) return 'speaking';
  if (replying) return 'thinking';
  return 'idle';
}

/** Biểu cảm của nhân vật khi nói một câu. */
export type AvatarMood = 'neutral' | 'happy' | 'sad' | 'surprised' | 'curious';

const SAD =
  /\b(sorry (to hear|about|for your|you)|i['’]m (so|very|really) sorry|that(['’]s| is| must be| must have been| sounds)( (so|really|very|quite|pretty))? (sad|tough|hard|awful|terrible|difficult|rough|painful|stressful)|that['’]s too bad|oh no)\b/i;
const HAPPY =
  /^perfect\b|\b(great|awesome|amazing|wonderful|fantastic|excellent|brilliant|exciting|congratulations|congrats|well done|good (job|work|luck)|nice (work|job|to meet)|(so|i['’]m|really) (happy|glad|proud)|that['’]s( (so|really|very))? (good|nice|cool|lovely|fun)|haha)\b/i;
const SURPRISED =
  /\b(wow|no way|seriously\?|really\?|unbelievable|incredible|what a surprise|oh my (god|gosh|goodness))|^oh,? (you|really)\b.*\?/i;
const NEGATED = /\b(not|never)\b|n['’]t\b/i;

/**
 * FR-013: biểu cảm theo chính câu nhân vật đang nói: khen hay vui thì cười, chia buồn thì lo lắng,
 * nghe chuyện bất ngờ thì ngạc nhiên, hỏi lại người học thì tò mò.
 * shortcut: chỉ nhận các cụm từ quen thuộc, còn lại là bình thường; khi cần chính xác hơn thì để
 * mô hình gắn nhãn cảm xúc cho từng câu.
 */
export function moodOf(sentence: string | undefined): AvatarMood {
  if (!sentence) return 'neutral';
  if (SAD.test(sentence)) return 'sad';
  if (HAPPY.test(sentence) && !NEGATED.test(sentence)) return 'happy';
  if (SURPRISED.test(sentence)) return 'surprised';
  return sentence.trimEnd().endsWith('?') ? 'curious' : 'neutral';
}
