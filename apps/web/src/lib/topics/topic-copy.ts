/**
 * Vietnamese texts of the topic screens (feature 005). The services send codes and enum values;
 * the web picks the words. No imports, so `node --test` can load it directly.
 */

export const CATEGORY_LABEL = {
  everyday: 'Đời sống hằng ngày',
  situations: 'Tình huống',
  work_study: 'Công việc & học tập',
  travel: 'Du lịch',
  health: 'Sức khỏe & thể thao',
  technology: 'Công nghệ',
  culture: 'Văn hóa & giải trí',
  society: 'Xã hội & môi trường',
} as const;

export const KIND_LABEL = { library: 'Chủ đề có sẵn', own: 'Chủ đề của tôi' } as const;

const ERROR_TEXT: Record<string, string> = {
  NOT_FOUND: 'Không tìm thấy chủ đề này.',
  VALIDATION_FAILED: 'Dữ liệu chủ đề chưa hợp lệ. Hãy kiểm tra lại các trường bên dưới nhé.',
  LLM_UNAVAILABLE: 'Chưa tạo được bản nháp lúc này. Bạn thử lại nhé.',
  LLM_RATE_LIMITED: 'Hệ thống đang bận, bạn thử lại sau ít giây nhé.',
  UPSTREAM_UNAVAILABLE: 'Không kết nối được tới máy chủ. Thử lại sau nhé.',
  UNAUTHENTICATED: 'Phiên đăng nhập đã hết. Hãy đăng nhập lại.',
};

export function topicErrorText(code: string): string {
  return ERROR_TEXT[code] ?? 'Đã có lỗi xảy ra. Thử lại sau nhé.';
}

/** The level a learner's filter starts on: their own (C1 for C2), or all levels when unknown. */
export function defaultTopicLevel(cefrLevel: string | null | undefined): string {
  if (!cefrLevel) return '';
  return cefrLevel === 'C2' ? 'C1' : cefrLevel;
}

/** Words of a topic shown as "6 từ". */
export function wordCountLabel(count: number): string {
  return `${count} từ vựng`;
}

/** Note shown alongside a draft generated from an attached document (never saved). */
export function documentNoteLabel(note: {
  fileName: string;
  characters: number;
  truncated: boolean;
}): string {
  if (note.truncated) {
    return `Tệp "${note.fileName}": đã dùng 6000/${note.characters} ký tự đầu (phần còn lại đã cắt bớt).`;
  }
  return `Tệp "${note.fileName}": đã dùng ${note.characters} ký tự.`;
}
