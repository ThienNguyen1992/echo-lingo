import { IMAGE_ERROR_CODES, IMAGE_LIMITS } from '@echo-lingo/contracts';

import { MemoryUploadInterceptor } from '../common/memory-upload.interceptor';

/** The multipart field that carries the photo. */
export const IMAGE_FIELD = 'image';

/**
 * Reads the photo of an upload turn into memory (never to disk, FR-026) and refuses more than
 * `UPLOAD_MAX_BYTES` with 413 `IMAGE_TOO_LARGE`.
 */
export class ImageUploadInterceptor extends MemoryUploadInterceptor {
  constructor() {
    super({
      field: IMAGE_FIELD,
      maxBytes: IMAGE_LIMITS.UPLOAD_MAX_BYTES,
      tooLarge: { code: IMAGE_ERROR_CODES.IMAGE_TOO_LARGE, message: 'The photo is too large' },
    });
  }
}
