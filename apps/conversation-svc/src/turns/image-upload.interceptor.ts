import { IMAGE_ERROR_CODES, IMAGE_LIMITS } from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { PayloadTooLargeException } from '@nestjs/common';
import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { throwError } from 'rxjs';
import type { Observable } from 'rxjs';

/** The multipart field that carries the photo. */
export const IMAGE_FIELD = 'image';

/**
 * Reads the photo of an upload turn into memory (never to disk, FR-026) and refuses more than
 * `UPLOAD_MAX_BYTES` with 413 `IMAGE_TOO_LARGE` instead of multer's generic error.
 */
export class ImageUploadInterceptor implements NestInterceptor {
  private readonly upload = new (FileInterceptor(IMAGE_FIELD, {
    limits: { fileSize: IMAGE_LIMITS.UPLOAD_MAX_BYTES, files: 1, fields: 4, parts: 6 },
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
    return new ApiException(413, IMAGE_ERROR_CODES.IMAGE_TOO_LARGE, 'The photo is too large');
  }
  return error;
}
