import { DOCUMENT_ERROR_CODES, DOCUMENT_LIMITS } from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { PayloadTooLargeException } from '@nestjs/common';
import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { throwError } from 'rxjs';
import type { Observable } from 'rxjs';

/** Multipart field carrying the attached document for `POST /topics/drafts/from-document`. */
export const DOCUMENT_FIELD = 'document';

/**
 * Reads an attached document into memory (never disk, FR-008) with a strict 2 MB limit
 * (`DOCUMENT_LIMITS.maxBytes`) and maps multer's size error to 413 `DOCUMENT_TOO_LARGE`.
 */
export class DocumentUploadInterceptor implements NestInterceptor {
  private readonly upload = new (FileInterceptor(DOCUMENT_FIELD, {
    limits: { fileSize: DOCUMENT_LIMITS.maxBytes, files: 1, fields: 4, parts: 6 },
    // Browsers send file names as UTF-8; multer would read them as latin1 and break Vietnamese letters.
    defParamCharset: 'utf8',
  }))();

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    try {
      return await this.upload.intercept(context, next);
    } catch (error) {
      return throwError(() => mapDocumentUploadError(error));
    }
  }
}

function mapDocumentUploadError(error: unknown): unknown {
  if (error instanceof PayloadTooLargeException) {
    return new ApiException(
      413,
      DOCUMENT_ERROR_CODES.DOCUMENT_TOO_LARGE,
      'The attached file is larger than 2 MB',
    );
  }
  return error;
}
