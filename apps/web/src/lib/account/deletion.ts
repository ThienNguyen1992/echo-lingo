/**
 * Feature 015 (T011): the rules and Vietnamese wording of "Xoá tài khoản".
 * No imports, so `node --test` can load it directly.
 */

export type ConfirmationKind = 'password' | 'email';

export const DELETE_ACCOUNT_COPY = {
  heading: 'Xoá tài khoản',
  warning:
    'Xoá tài khoản sẽ xoá vĩnh viễn hồ sơ, các buổi trò chuyện, báo cáo, bản ghi giọng nói và chủ đề của riêng bạn. Việc này không thể hoàn tác.',
  open: 'Xoá tài khoản của tôi',
  passwordLabel: 'Nhập mật khẩu để xác nhận',
  emailLabel: 'Nhập email của tài khoản để xác nhận',
  emailHint: 'Tài khoản này đăng nhập bằng Google nên chưa có mật khẩu.',
  confirm: 'Xoá vĩnh viễn',
  cancel: 'Huỷ',
  deleting: 'Đang xoá…',
  deletedNotice: 'Tài khoản của bạn đã được xoá.',
  wrongPassword: 'Mật khẩu chưa đúng.',
  wrongEmail: 'Email chưa khớp với tài khoản.',
  rateLimited: 'Bạn thử quá nhiều lần. Vui lòng đợi một phút rồi thử lại.',
  unreachable: 'Không kết nối được tới máy chủ. Vui lòng thử lại.',
  generic: 'Chưa xoá được tài khoản. Vui lòng thử lại.',
} as const;

/** Where the learner lands after the account is gone; the login page shows the notice. */
export const AFTER_DELETE_PATH = '/login?deleted=1';

/** A password account confirms with the password; a Google-only account with its own e-mail. */
export function confirmationKindOf(hasPassword: boolean): ConfirmationKind {
  return hasPassword ? 'password' : 'email';
}

/** The request body: exactly one field. The password is sent as typed, the e-mail trimmed. */
export function deleteRequestBody(
  kind: ConfirmationKind,
  value: string,
): { password: string } | { confirmEmail: string } {
  return kind === 'password' ? { password: value } : { confirmEmail: value.trim() };
}

/** Enables the button only when the field is filled; the server makes the real decision. */
export function canConfirmDeletion(kind: ConfirmationKind, value: string): boolean {
  return kind === 'password' ? value.length > 0 : value.trim().length > 0;
}

/**
 * What to tell the learner when the server refuses. A wrong confirmation is told apart from other
 * failures but never says which part of the account was wrong.
 */
export function deleteErrorMessage(
  kind: ConfirmationKind,
  failure: { status: number; code?: string } | null,
): string {
  if (!failure) return DELETE_ACCOUNT_COPY.generic;
  if (failure.status === 0) return DELETE_ACCOUNT_COPY.unreachable;
  if (failure.code === 'ACCOUNT_CONFIRMATION_INVALID') {
    return kind === 'password' ? DELETE_ACCOUNT_COPY.wrongPassword : DELETE_ACCOUNT_COPY.wrongEmail;
  }
  if (failure.code === 'RATE_LIMITED') return DELETE_ACCOUNT_COPY.rateLimited;
  return DELETE_ACCOUNT_COPY.generic;
}
