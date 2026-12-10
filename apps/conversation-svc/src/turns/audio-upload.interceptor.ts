import { AUDIO_MAX_BYTES } from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { PayloadTooLargeException } from '@nestjs/common';
import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { throwError } from 'rxjs';
import type { Observable } from 'rxjs';

/** The multipart field that carries the recording. */
export const AUDIO_FIELD = 'audio';

/**
 * Reads the recording of a spoken turn into memory (never to disk, FR-028) and refuses more than
 * `AUDIO_MAX_BYTES` with 413 `AUDIO_TOO_LARGE` instead of multer's generic error.
 */
export class AudioUploadInterceptor implements NestInterceptor {
  private readonly upload = new (FileInterceptor(AUDIO_FIELD, {
    limits: { fileSize: AUDIO_MAX_BYTES, files: 1, fields: 4, parts: 6 },
  }))();

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    try {
      return await this.upload.intercept(context, next);
    } catch (error) {
      return throwError(() => mapUploadError(error));
    }
  }
}

function mapUploadError(error: unknown): unknown {
  if (error instanceof PayloadTooLargeException) {
    return new ApiException(413, 'AUDIO_TOO_LARGE', 'The recording is too large');
  }
  return error;
}
