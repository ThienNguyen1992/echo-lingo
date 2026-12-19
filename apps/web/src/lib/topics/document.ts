/**
 * Pure client-side checks and error copy for attached documents (feature 013, T011).
 * No imports, so `node --test` can execute it directly alongside `document.test.mjs`.
 */

export const DOCUMENT_MAX_BYTES = 2_097_152;
export const DOCUMENT_MAX_CHARS = 6000;
export const DOCUMENT_ACCEPT = '.pdf,.docx,.txt';
export const DOCUMENT_ALLOWED_EXTENSIONS = ['pdf', 'docx', 'txt'] as const;

/** Lowercase extension without the leading dot, or `''` if the name has none. */
export function documentExtensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  if (dot <= 0 || dot === fileName.length - 1) return '';
  return fileName.slice(dot + 1).toLowerCase();
}

/** Fast extension pre-check in the browser; the server validates content bytes (FR-002). */
export function isAllowedDocumentFileName(fileName: string): boolean {
  const ext = documentExtensionOf(fileName.trim());
  return (DOCUMENT_ALLOWED_EXTENSIONS as readonly string[]).includes(ext);
}

/** Formats a byte count into a short human-readable label (e.g. "12 KB", "1.5 MB"). */
export function formatDocumentSize(bytes: number): string {
  if (bytes < 1024) return `${Math.max(0, Math.round(bytes))} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Returns a Vietnamese error message when the picked file fails extension or 2 MB checks. */
export function validatePickedDocument(file: { name: string; size: number }): string | null {
  if (!isAllowedDocumentFileName(file.name)) {
    return 'Chỉ hỗ trợ tệp PDF, DOCX hoặc TXT. Hãy chọn đúng định dạng hoặc xuất sang TXT nhé.';
  }
  if (file.size > DOCUMENT_MAX_BYTES) {
    return 'Tệp lớn hơn giới hạn 2 MB. Hãy chọn tệp nhỏ hơn trước khi gửi nhé.';
  }
  return null;
}

const DOCUMENT_ERROR_TEXT: Record<string, string> = {
  DOCUMENT_TOO_LARGE:
    'Tệp vượt quá giới hạn 2 MB. Hãy chọn tệp nhỏ hơn hoặc tách bớt trang trước khi gửi nhé.',
  DOCUMENT_UNSUPPORTED:
    'Định dạng tệp không được hỗ trợ. Hãy dùng PDF, DOCX hoặc văn bản UTF-8 TXT nhé.',
  DOCUMENT_UNREADABLE:
    'Không đọc được chữ từ tệp này (có thể là PDF dạng ảnh quét, tệp trống, bị hỏng hoặc có mật khẩu). Hãy dùng PDF có chữ chọn được hoặc tệp TXT.',
  DOCUMENT_PERSONAL_DATA:
    'Bản nháp tạo ra vẫn còn email hoặc số điện thoại. Hãy xóa các dòng liên hệ khỏi tài liệu rồi thử lại nhé.',
  DOCUMENT_MISSING:
    'Chưa có tệp đính kèm. Hãy chọn một tệp PDF, DOCX hoặc TXT hoặc bỏ chọn đính kèm để tạo theo mô tả.',
};

/** Maps a server `DOCUMENT_*` code to actionable Vietnamese copy; returns `null` for non-document codes. */
export function documentErrorText(code: string): string | null {
  return DOCUMENT_ERROR_TEXT[code] ?? null;
}
