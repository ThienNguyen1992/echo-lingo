import { ApiException } from '@echo-lingo/nest-common';
import { PayloadTooLargeException } from '@nestjs/common';
import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { MulterOptions } from '@nestjs/platform-express/multer/interfaces/multer-options.interface';
import { throwError } from 'rxjs';
import type { Observable } from 'rxjs';

export interface MemoryUploadOptions extends Pick<MulterOptions, 'defParamCharset'> {
  /** The multipart field that carries the file. */
  field: string;
  maxBytes: number;
  /** What a larger file is answered with (413), instead of multer's generic error. */
  tooLarge: { code: string; message: string };
}

/**
 * Template Method pattern (https://refactoring.guru/design-patterns/template-method): reads the one file of
 * a multipart request into memory, never to disk; a subclass only says which field, how large and which error.
 */
export abstract class MemoryUploadInterceptor implements NestInterceptor {
  private readonly upload: NestInterceptor;
  private readonly tooLarge: MemoryUploadOptions['tooLarge'];

  protected constructor({ field, maxBytes, tooLarge, ...multer }: MemoryUploadOptions) {
    this.tooLarge = tooLarge;
    this.upload = new (FileInterceptor(field, {
      limits: { fileSize: maxBytes, files: 1, fields: 4, parts: 6 },
      ...multer,
    }))();
  }

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    try {
      return await this.upload.intercept(context, next);
    } catch (error) {
      return throwError(() => this.mapError(error));
    }
  }

  private mapError(error: unknown): unknown {
    if (!(error instanceof PayloadTooLargeException)) return error;
    return new ApiException(413, this.tooLarge.code, this.tooLarge.message);
  }
}
