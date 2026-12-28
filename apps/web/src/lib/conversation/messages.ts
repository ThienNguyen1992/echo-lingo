/**
 * T051: Vietnamese texts of the conversation screens. The gateway and conversation-svc send
 * codes (CONVERSATION_ERROR_CODES, RATE_LIMITED…); the web picks the words. No imports, so
 * `node --test` can load it directly.
 */
const ERROR_TEXT: Record<string, string> = {
  UNAUTHENTICATED: 'Phiên đăng nhập đã hết. Hãy đăng nhập lại.',
  NOT_FOUND: 'Không tìm thấy cuộc trò chuyện này.',
  VALIDATION_FAILED: 'Tin nhắn cần từ 1 đến 1.000 ký tự.',
  RATE_LIMITED: 'Bạn gửi hơi nhanh. Chờ một chút rồi gửi tiếp nhé.',
  SESSION_ENDED: 'Cuộc trò chuyện đã kết thúc.',
  REPLY_IN_PROGRESS: 'Bạn AI đang trả lời, chờ một chút nhé.',
  LLM_UNAVAILABLE: 'Bạn AI chưa trả lời được. Hãy gửi lại tin nhắn.',
  LLM_RATE_LIMITED: 'Bạn AI đang bận. Thử lại sau ít giây nhé.',
  LLM_BLOCKED: 'Bạn AI không thể trả lời tin nhắn này. Hãy thử nói cách khác.',
  UPSTREAM_TIMEOUT: 'Bạn AI trả lời quá lâu. Hãy gửi lại tin nhắn.',
  UPSTREAM_UNAVAILABLE: 'Không kết nối được tới máy chủ. Thử lại sau nhé.',
  AUDIO_TOO_LARGE: 'Bản ghi quá lớn (tối đa 10 MB). Hãy nói ngắn hơn rồi thử lại.',
  AUDIO_INVALID: 'Không đọc được bản ghi này. Hãy thử nói lại, hoặc gõ tin nhắn.',
  IMAGE_TOO_LARGE: 'Ảnh lớn hơn 5 MB. Hãy chọn ảnh nhỏ hơn.',
  IMAGE_UNSUPPORTED: 'Chỉ nhận ảnh jpg, png hoặc webp. Hãy chọn một ảnh khác.',
  IMAGE_UNREADABLE: 'Không đọc được ảnh này. Hãy chọn một ảnh khác.',
  MC_NOT_ACTIVE: 'Cuộc trò chuyện này không có các bước hướng dẫn.',
  STT_UNAVAILABLE: 'Chưa nhận dạng được giọng nói lúc này. Hãy thử lại, hoặc gõ tin nhắn.',
};

export function conversationErrorText(code: string): string {
  return ERROR_TEXT[code] ?? 'Đã có lỗi xảy ra. Thử lại sau nhé.';
}

export const PARTNER_NAME = 'Sam';

/** Name of each conversation mode in lists. */
export const MODE_LABEL: Record<string, string> = {
  free: 'Trò chuyện tự do',
  topic: 'Chủ đề có sẵn',
  custom: 'Chủ đề của tôi',
  image: 'Nói về bức ảnh',
};

/**
 * T066 (FR-025): row label in History. Free talk keeps "Trò chuyện tự do" so FR-026 and
 * feature 003/004 assertions stay unchanged; topics show their title or fall back to MODE_LABEL.
 */
export function sessionLabel(session: {
  mode: string;
  topicTitle?: string | null;
  topicKind?: string | null;
}): string {
  if (session.mode === 'free') return MODE_LABEL.free ?? 'Trò chuyện tự do';
  const title = session.topicTitle?.trim();
  if (!title) return MODE_LABEL[session.mode] ?? session.mode;
  const isOwn =
    session.topicKind === 'own' || (session.topicKind == null && session.mode === 'custom');
  return isOwn ? `Chủ đề của tôi: ${title}` : `Chủ đề: ${title}`;
}

/** Shown on a reply that was stopped (by the learner or by a failure). */
export const STOPPED_LABEL = 'Đã dừng';

/** While the partner writes. */
export const REPLYING_LABEL = `${PARTNER_NAME} đang trả lời…`;

/** "5 phút 42 giây", "42 giây", "1 giờ 3 phút" — the length of an ended conversation. */
export function formatDuration(totalSec: number): string {
  const sec = Math.max(0, Math.floor(totalSec));
  const hours = Math.floor(sec / 3600);
  const minutes = Math.floor((sec % 3600) / 60);
  const seconds = sec % 60;
  if (hours > 0) return minutes > 0 ? `${hours} giờ ${minutes} phút` : `${hours} giờ`;
  if (minutes > 0) return seconds > 0 ? `${minutes} phút ${seconds} giây` : `${minutes} phút`;
  return `${seconds} giây`;
}

/** Summary line of an ended conversation (FR-018, FR-015). */
export function endedSummary(
  durationSec: number,
  turnCount: number,
  targetWords?: { used: number; total: number } | null,
): string {
  const base = `Cuộc trò chuyện đã kết thúc · ${formatDuration(durationSec)} · ${turnCount} lượt`;
  return targetWords ? `${base} · ${targetWords.used}/${targetWords.total} từ mục tiêu` : base;
}

/** A piece of a reply: `index` is the sentence it is (for the highlight), null for what lies between. */
export interface Segment {
  text: string;
  index: number | null;
}

/**
 * Cuts a reply's text into its spoken sentences (T055). The sentences come from the server in
 * order and are the reply's own words (whitespace aside), so each is looked for after the one
 * before it; the text still being written, and anything not found, stays a plain piece.
 */
export function segmentBySentences(content: string, sentences: readonly string[]): Segment[] {
  const segments: Segment[] = [];
  let cursor = 0;
  for (const [index, sentence] of sentences.entries()) {
    const pattern = sentence
      .trim()
      .split(/\s+/)
      .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('\\s+');
    const found = pattern ? new RegExp(pattern, 'u').exec(content.slice(cursor)) : null;
    if (!found) break;
    if (found.index > 0) {
      segments.push({ text: content.slice(cursor, cursor + found.index), index: null });
    }
    segments.push({ text: found[0], index });
    cursor += found.index + found[0].length;
  }
  if (cursor < content.length) segments.push({ text: content.slice(cursor), index: null });
  return segments;
}

/** Shown once, when a sentence of the partner could not be spoken (the text is still there). */
export const VOICE_UNAVAILABLE_NOTE =
  'Chưa phát được giọng nói của bạn AI lúc này. Bạn vẫn đọc được tin nhắn.';
/** The control that unlocks sound after the browser blocked it (FR-017). */
export const PLAY_REPLY_LABEL = 'Nhấn để nghe bạn AI nói';
export const NO_AUDIO_LABEL = 'Không có âm thanh cho câu này';

/** Label of the temporary "please say that again" notice. */
export const REPEAT_NOTICE_LABEL = 'Bạn AI xin bạn nói lại';
