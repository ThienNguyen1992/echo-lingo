/**
 * Vietnamese texts for speaking (feature 004, US1). No imports, so `node --test` can load it.
 * A microphone failure is explained in words the learner can act on, never as a raw error name.
 */
export type MicProblem = 'denied' | 'no-device' | 'busy' | 'failed';

const MIC_TEXT: Record<MicProblem, string> = {
  denied:
    'Trình duyệt đang chặn micro. Bấm biểu tượng ổ khóa cạnh thanh địa chỉ, cho phép Micro rồi tải lại trang. Bạn vẫn có thể gõ tin nhắn.',
  'no-device':
    'Không tìm thấy micro. Hãy cắm micro (hoặc kiểm tra tai nghe) rồi thử lại. Bạn vẫn có thể gõ tin nhắn.',
  busy: 'Micro đang được ứng dụng khác dùng. Đóng ứng dụng đó rồi thử lại.',
  failed: 'Không bật được micro. Hãy thử lại, hoặc gõ tin nhắn.',
};

export function micProblemText(problem: MicProblem): string {
  return MIC_TEXT[problem];
}

const PROBLEM_BY_ERROR_NAME: Record<string, MicProblem> = {
  NotAllowedError: 'denied',
  SecurityError: 'denied',
  PermissionDeniedError: 'denied',
  NotFoundError: 'no-device',
  DevicesNotFoundError: 'no-device',
  OverconstrainedError: 'no-device',
  NotReadableError: 'busy',
  AbortError: 'busy',
  TrackStartError: 'busy',
};

/** Classifies what `getUserMedia` rejected with (a DOMException name) into what to tell the learner. */
export function classifyMicError(error: unknown): MicProblem {
  const name = (error as { name?: unknown } | null)?.name;
  return (typeof name === 'string' ? PROBLEM_BY_ERROR_NAME[name] : undefined) ?? 'failed';
}

/** The browser cannot record: the speak button is hidden and this note explains why. */
export const UNSUPPORTED_NOTE =
  'Trình duyệt này chưa hỗ trợ ghi âm, nên chưa nói được. Bạn vẫn có thể gõ tin nhắn.';

/** Released too soon (under 0.5 s): nothing is sent. */
export const TOO_SHORT_HINT =
  'Giữ nút lâu hơn một chút (ít nhất nửa giây) rồi thả ra khi nói xong.';

/** The 60 s limit stopped the recording; what was said so far is sent. */
export const LIMIT_NOTE = 'Đã đủ 60 giây nên mình đã dừng ghi và gửi phần bạn vừa nói.';

/** The connection was lost while recording (or before sending): nothing is sent. */
export const DISCARDED_NOTE = 'Mất kết nối nên bản ghi đã bị bỏ. Khi có mạng lại, hãy nói lại nhé.';

export const SPEAK_LABEL = 'Giữ để nói';
export const SPEAK_HINT = 'Giữ nút (hoặc phím Space) để nói, thả ra khi xong.';
export const CANCEL_HINT = 'Muốn huỷ: kéo ra xa nút rồi thả, hoặc bấm Esc.';
export const CANCELLED_NOTE = 'Đã huỷ bản ghi, chưa gửi gì cả.';
export const RECOGNISING_LABEL = 'Đang nhận dạng giọng nói…';
