import type { IncomingHttpHeaders } from 'node:http';

import { ERROR_CODES, USER_ID_HEADER, Uuid } from '@echo-lingo/contracts';
import type { ExecutionContext } from '@nestjs/common';
import { createParamDecorator } from '@nestjs/common';

import { ApiException } from '../errors/api-exception';

/**
 * The learner id the gateway set from the verified access token (feature 002). Throws
 * 401 UNAUTHENTICATED when it is missing or not a UUID — e.g. a request that bypassed the
 * gateway. Services never take a learner id from the URL or the body.
 */
export function readUserId(headers: IncomingHttpHeaders): string {
  const value = headers[USER_ID_HEADER];
  const parsed = Uuid.safeParse(Array.isArray(value) ? undefined : value);
  if (!parsed.success) {
    throw new ApiException(401, ERROR_CODES.UNAUTHENTICATED, 'Sign in to continue');
  }
  return parsed.data;
}

/** `@CurrentUserId() userId: string` in a controller method. */
export const CurrentUserId = createParamDecorator((_data: unknown, ctx: ExecutionContext) =>
  readUserId(ctx.switchToHttp().getRequest<{ headers: IncomingHttpHeaders }>().headers),
);
