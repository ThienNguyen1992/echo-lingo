import { DOCUMENT_ERROR_CODES, DOCUMENT_LIMITS } from '@echo-lingo/contracts';

import { MemoryUploadInterceptor } from '../common/memory-upload.interceptor';

/** Multipart field carrying the attached document for `POST /topics/drafts/from-document`. */
export const DOCUMENT_FIELD = 'document';

/**
 * Reads an attached document into memory (never disk, FR-008) with a strict 2 MB limit
 * (`DOCUMENT_LIMITS.maxBytes`), else 413 `DOCUMENT_TOO_LARGE`.
 */
export class DocumentUploadInterceptor extends MemoryUploadInterceptor {
  constructor() {
    super({
      field: DOCUMENT_FIELD,
      maxBytes: DOCUMENT_LIMITS.maxBytes,
      tooLarge: {
        code: DOCUMENT_ERROR_CODES.DOCUMENT_TOO_LARGE,
        message: 'The attached file is larger than 2 MB',
      },
      // Browsers send file names as UTF-8; multer would read them as latin1 and break Vietnamese letters.
      defParamCharset: 'utf8',
    });
  }
}
