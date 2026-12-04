import {
  AUTH_ERROR_CODES,
  ERROR_CODES,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from '@echo-lingo/contracts';
import type { z } from 'zod';

import { ApiError } from '@/lib/api-client';

/**
 * Vietnamese messages for the auth forms. The rules come from @echo-lingo/contracts (the same
 * schemas user-svc checks); only the wording is local.
 */
export const viAuthErrors: z.core.$ZodErrorMap = (issue) => {
  const field = issue.path?.[0];
  if (field === 'email') return 'Email không hợp lệ.';
  if (field === 'password') {
    if (issue.code === 'too_big') return `Mật khẩu tối đa ${PASSWORD_MAX_LENGTH} ký tự.`;
    if (issue.code === 'too_small' && issue.minimum === 1) return 'Vui lòng nhập mật khẩu.';
    return `Mật khẩu cần ít nhất ${PASSWORD_MIN_LENGTH} ký tự.`;
  }
  if (field === 'displayName') return 'Tên hiển thị cần từ 1 đến 50 ký tự.';
  return undefined;
};

/** What to tell the learner when the server refuses (never which part was wrong, FR-004). */
export function authErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Đã có lỗi xảy ra. Vui lòng thử lại.';
  switch (error.body?.code) {
    case AUTH_ERROR_CODES.EMAIL_TAKEN:
      return 'Email này đã có tài khoản. Hãy đăng nhập.';
    case AUTH_ERROR_CODES.INVALID_CREDENTIALS:
      return 'Email hoặc mật khẩu không đúng.';
    case ERROR_CODES.RATE_LIMITED:
      return 'Bạn thử quá nhiều lần. Vui lòng đợi một phút rồi thử lại.';
    case ERROR_CODES.VALIDATION_FAILED:
      return 'Thông tin chưa hợp lệ. Vui lòng kiểm tra lại.';
    default:
      return error.status === 0
        ? 'Không kết nối được tới máy chủ. Vui lòng thử lại.'
        : 'Đã có lỗi xảy ra. Vui lòng thử lại.';
  }
}
