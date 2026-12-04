import { Injectable } from '@nestjs/common';
import type { PipeTransform } from '@nestjs/common';
import type { ZodType } from 'zod';

/**
 * Validates a request body with a shared contract schema. A ZodError becomes 400
 * `VALIDATION_FAILED` with field paths in `details` (nest-common AllExceptionsFilter); issue
 * messages never contain the submitted values.
 */
@Injectable()
export class ZodBodyPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T>) {}

  transform(value: unknown): T {
    return this.schema.parse(value ?? {});
  }
}
