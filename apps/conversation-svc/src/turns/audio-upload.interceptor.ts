import { AUDIO_MAX_BYTES } from '@echo-lingo/contracts';

import { MemoryUploadInterceptor } from '../common/memory-upload.interceptor';

/** The multipart field that carries the recording. */
export const AUDIO_FIELD = 'audio';

/**
 * Reads the recording of a spoken turn into memory (never to disk, FR-028) and refuses more than
 * `AUDIO_MAX_BYTES` with 413 `AUDIO_TOO_LARGE`.
 */
export class AudioUploadInterceptor extends MemoryUploadInterceptor {
  constructor() {
    super({
      field: AUDIO_FIELD,
      maxBytes: AUDIO_MAX_BYTES,
      tooLarge: { code: 'AUDIO_TOO_LARGE', message: 'The recording is too large' },
    });
  }
}
