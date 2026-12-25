import { HttpException } from '@nestjs/common';

/** An error with an explicit data-model.md ErrorResponse.code (e.g. `UPSTREAM_UNAVAILABLE`). */
export class ApiException extends HttpException {
  constructor(
    status: number,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message, status);
  }
}
