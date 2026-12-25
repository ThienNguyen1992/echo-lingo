/**
 * T062 (feature 007, US4, FR-024, FR-025): what the page checks about a photo before anything is sent, and the
 * Vietnamese words of the upload. The server checks again from the bytes; these checks only spare the learner a
 * wait and a request. No imports, so `node --test` loads it directly.
 */

/** FR-024: an uploaded photo is at most 5 MB (the same number as the gateway's and the service's). */
export const UPLOAD_MAX_BYTES = 5 * 1024 * 1024;
export const UPLOAD_TYPES: readonly string[] = ['image/jpeg', 'image/png', 'image/webp'];
/** The file picker's filter. */
export const UPLOAD_ACCEPT = UPLOAD_TYPES.join(',');
/** The longest caption that may go with a photo (the same number as a typed message). */
export const UPLOAD_CAPTION_MAX = 1000;

export const UPLOAD_COPY = {
  /** The button next to the message box. */
  /** Opens the file picker; "Gửi ảnh" in the preview is what sends. */
  button: 'Thêm ảnh của bạn',
  /** The panel that shows the chosen photo. */
  previewLabel: 'Ảnh của bạn',
  previewAlt: 'Ảnh bạn vừa chọn',
  captionLabel: 'Lời nhắn kèm ảnh (không bắt buộc)',
  captionPlaceholder: 'Ví dụ: Đây là chuyến đi Đà Lạt của mình…',
  send: 'Gửi ảnh',
  cancel: 'Bỏ ảnh',
  /** Shown before the first photo of a conversation goes; later ones keep it one click away (FR-028). */
  notice:
    'Ảnh được gửi tới một mô hình AI để xem trong cuộc trò chuyện này và không được lưu trên máy chủ. Khi bạn tải lại trang, ảnh sẽ không còn hiện. Đừng gửi ảnh có người hoặc thông tin mà bạn không muốn chia sẻ.',
  noticeAgain: 'Ảnh của bạn được dùng thế nào?',
  tooLarge: 'Ảnh lớn hơn 5 MB. Hãy chọn ảnh nhỏ hơn.',
  unsupported: 'Chỉ nhận ảnh jpg, png hoặc webp. Hãy chọn một ảnh khác.',
  empty: 'Không đọc được ảnh này. Hãy chọn một ảnh khác.',
  /** The photo is fine but could not go now (connection lost, or the partner is still answering). */
  notSent: 'Chưa gửi được ảnh lúc này. Hãy thử lại sau giây lát.',
} as const;

/**
 * The Vietnamese refusal for a file the learner picked, or null when it may be sent. The size is checked first,
 * like the server does, so a huge file of the wrong type is told it is too big only when it is a photo type.
 */
export function refusalFor(file: { size: number; type: string }): string | null {
  if (!UPLOAD_TYPES.includes(file.type)) return UPLOAD_COPY.unsupported;
  if (file.size === 0) return UPLOAD_COPY.empty;
  if (file.size > UPLOAD_MAX_BYTES) return UPLOAD_COPY.tooLarge;
  return null;
}

/** Conversations in which the one-time notice was already shown (kept in this page only). */
const noticed = new Set<string>();

/** True until a photo has gone in this conversation: then the notice is shown before it (FR-028). */
export function needsNotice(sessionId: string): boolean {
  return !noticed.has(sessionId);
}

export function markNoticed(sessionId: string): void {
  noticed.add(sessionId);
}
