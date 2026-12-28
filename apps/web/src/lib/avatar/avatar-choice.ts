/**
 * T029 (research R11, data-model.md): cài đặt nhân vật theo thiết bị (`echo.avatar`),
 * quyết định chọn 2D hay 3D cùng dòng thông báo ngắn khi phải lùi về 2D.
 */
export const AVATAR_STORAGE_KEY = 'echo.avatar';
export const AVATAR_CHOICES = ['auto', '3d', '2d'] as const;
export type AvatarChoice = (typeof AVATAR_CHOICES)[number];
export const DEFAULT_AVATAR_CHOICE: AvatarChoice = 'auto';

export const AVATAR_MODEL_URL = '/avatar/partner.vrm';
export const AVATAR_MODEL_TIMEOUT_MS = 8000;

export const AVATAR_NOTICE_NO_WEBGL = 'Trình duyệt không hỗ trợ 3D nên đang dùng nhân vật 2D.';
export const AVATAR_NOTICE_MODEL_ERROR = 'Chưa tải được mẫu nhân vật 3D nên đang dùng nhân vật 2D.';

export const AVATAR_CHOICE_COPY: Readonly<
  Record<AvatarChoice, { label: string; description: string }>
> = {
  auto: {
    label: 'Tự động',
    description:
      'Dùng nhân vật 3D khi trình duyệt và mẫu sẵn sàng, tự chuyển về 2D nếu không hỗ trợ.',
  },
  '3d': {
    label: '3D',
    description: 'Ưu tiên nhân vật 3D; tự quay về 2D nếu máy hoặc mẫu chưa sẵn sàng.',
  },
  '2d': {
    label: '2D',
    description: 'Nhân vật 2D nhẹ nhàng, phù hợp cho máy yếu hoặc khi muốn tiết kiệm pin.',
  },
};

type ReadableStorage = Pick<Storage, 'getItem'>;
type WritableStorage = Pick<Storage, 'setItem'>;

export function isAvatarChoice(value: unknown): value is AvatarChoice {
  return AVATAR_CHOICES.some((allowed) => allowed === value);
}

/** Đọc lựa chọn `echo.avatar`; quay về `auto` nếu thiếu, không hợp lệ hoặc storage bị chặn. */
export function readAvatarChoice(storage: ReadableStorage | undefined): AvatarChoice {
  try {
    const stored = storage?.getItem(AVATAR_STORAGE_KEY);
    return isAvatarChoice(stored) ? stored : DEFAULT_AVATAR_CHOICE;
  } catch {
    return DEFAULT_AVATAR_CHOICE;
  }
}

/** Ghi lựa chọn `echo.avatar` vào localStorage; bỏ qua êm nếu storage bị chặn. */
export function writeAvatarChoice(
  storage: WritableStorage | undefined,
  choice: AvatarChoice,
): void {
  try {
    storage?.setItem(AVATAR_STORAGE_KEY, choice);
  } catch {
    // Storage bị chặn: giữ lựa chọn trong bộ nhớ cho đến khi đóng trang.
  }
}

export interface AvatarDecisionInput {
  choice: AvatarChoice;
  webgl: boolean;
  modelOk: boolean;
}

export interface AvatarDecision {
  mode: '2d' | '3d';
  notice: string | null;
}

/**
 * Quyết định dùng bản 2D hay 3D kèm thông báo ngắn cho người học khi có fallback.
 * Chỉ người đã chọn hẳn 3D mới cần biết vì sao không thấy nó; `auto` lùi về 2D trong im lặng.
 */
export function decideAvatar({ choice, webgl, modelOk }: AvatarDecisionInput): AvatarDecision {
  if (choice === '2d') return { mode: '2d', notice: null };
  if (webgl && modelOk) return { mode: '3d', notice: null };
  if (choice === 'auto') return { mode: '2d', notice: null };
  return { mode: '2d', notice: webgl ? AVATAR_NOTICE_MODEL_ERROR : AVATAR_NOTICE_NO_WEBGL };
}
