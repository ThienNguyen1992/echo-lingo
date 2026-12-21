import { PASSWORD_MIN_LENGTH, VOICE_ACCENTS, VOICE_IDS } from '@echo-lingo/contracts';
import type { SpeechRate, VoiceAccent, VoiceId } from '@echo-lingo/contracts';

/** T053 / T035: nội dung tiếng Việt trên trang Cài đặt (các id lấy từ @echo-lingo/contracts). */
export const VOICE_COPY: Record<VoiceId, string> = {
  af_heart: 'Heart — giọng nữ (Mỹ)',
  am_michael: 'Michael — giọng nam (Mỹ)',
  bf_emma: 'Emma — giọng nữ (Anh)',
  bm_george: 'George — giọng nam (Anh)',
};

export const VOICE_ACCENT_LABELS: Readonly<Record<VoiceAccent, string>> = {
  american: 'Anh–Mỹ',
  british: 'Anh–Anh',
};

export const VOICE_GROUPS: readonly {
  accent: VoiceAccent;
  label: string;
  voices: readonly VoiceId[];
}[] = (['american', 'british'] as const).map((accent) => ({
  accent,
  label: VOICE_ACCENT_LABELS[accent],
  voices: VOICE_IDS.filter((id) => VOICE_ACCENTS[id] === accent),
}));

export const SPEED_COPY: Record<SpeechRate, string> = {
  slow: 'Chậm — dễ nghe hơn',
  normal: 'Bình thường',
};

/** Pre-generated sample of each voice (research R7); missing files are handled by the player. */
export const voiceSampleUrl = (voice: VoiceId) => `/voices/${voice}.ogg`;

/** One message per field path of a VALIDATION_FAILED issue (FR-019). */
export function settingsFieldMessage(path: string): string {
  const field = path.split('.')[0];
  switch (field) {
    case 'displayName':
      return 'Tên hiển thị cần từ 1 đến 50 ký tự.';
    case 'cefrLevel':
      return 'Hãy chọn một trình độ.';
    case 'goals':
      return 'Hãy chọn ít nhất một mục tiêu.';
    case 'preferredVoice':
      return 'Hãy chọn một giọng đọc.';
    case 'speechRate':
      return 'Hãy chọn tốc độ nói.';
    case 'newPassword':
      return `Mật khẩu cần ít nhất ${PASSWORD_MIN_LENGTH} ký tự.`;
    case 'confirmPassword':
      return 'Hai mật khẩu chưa khớp nhau.';
    default:
      return 'Thông tin chưa hợp lệ. Vui lòng kiểm tra lại.';
  }
}

/** `{ field: message }` from zod-like issues (client check or the server's `details.issues`). */
export function fieldErrors(issues: readonly { path: string }[]): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const { path } of issues) {
    const field = path.split('.')[0] || 'form';
    errors[field] ??= settingsFieldMessage(path);
  }
  return errors;
}
