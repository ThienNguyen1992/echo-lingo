import type { CorrectionMode } from '@echo-lingo/contracts';

/** T018 (feature 012, FR-001): the three correction modes, in the order they are shown. */
export const MODE_ORDER: readonly CorrectionMode[] = [
  'fluency_first',
  'balanced',
  'accuracy_first',
];

/** Balanced is what every learner starts with (FR-003). */
export const DEFAULT_MODE: CorrectionMode = 'balanced';

export interface ModeCopy {
  /** The name shown on the card and in the chat header. */
  name: string;
  /** One or two sentences: what the partner does with your mistakes in this mode. */
  description: string;
}

export const MODE_COPY: Record<CorrectionMode, ModeCopy> = {
  fluency_first: {
    name: 'Ưu tiên trôi chảy',
    description:
      'Bạn AI không ngắt lời bạn. Mọi lỗi được lưu lại để xem sau trong báo cáo cuối buổi.',
  },
  balanced: {
    name: 'Cân bằng',
    description:
      'Chỉ hiện thẻ sửa lỗi khi lỗi làm đổi nghĩa hoặc bạn lặp lại lỗi đó. Tối đa một thẻ mỗi lượt.',
  },
  accuracy_first: {
    name: 'Ưu tiên chính xác',
    description:
      'Hiện thẻ sửa cho từng lỗi ngữ pháp và cách dùng từ ngay sau lượt nói của bạn, tối đa ba thẻ mỗi lượt. Khi bạn nói bằng giọng, có thêm góp ý phát âm.',
  },
};

/** The name of a mode; anything unknown reads as the default (an older profile has none). */
export function modeName(mode: CorrectionMode | undefined): string {
  return MODE_COPY[mode ?? DEFAULT_MODE]?.name ?? MODE_COPY[DEFAULT_MODE].name;
}

/** Shown when the mode could not be saved. */
export const MODE_SAVE_ERROR = 'Chưa lưu được cách sửa lỗi. Vui lòng thử lại.';
