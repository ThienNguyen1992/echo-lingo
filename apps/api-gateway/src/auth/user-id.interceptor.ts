import type { ClientRequest, IncomingMessage } from 'node:http';

import { USER_ID_HEADER } from '@echo-lingo/contracts';

const VERIFIED_USER_ID = Symbol('echo-lingo.verifiedUserId');

type WithUserId = IncomingMessage & { [VERIFIED_USER_ID]?: string };

/** Called by JwtAuthGuard once the token is verified: the `sub` claim is the learner id. */
export function setVerifiedUserId(req: IncomingMessage, userId: string): void {
  (req as WithUserId)[VERIFIED_USER_ID] = userId;
}

export function verifiedUserIdOf(req: IncomingMessage): string | undefined {
  return (req as WithUserId)[VERIFIED_USER_ID];
}

/**
 * Sets `x-user-id` on the upstream request from the verified token, never from the client
 * (T037). Called from the proxy's `proxyReq` hook — a Nest interceptor would not see proxied
 * routes. Without a verified token (public routes) the header is simply absent.
 */
export function forwardUserId(proxyReq: ClientRequest, req: IncomingMessage): void {
  proxyReq.removeHeader(USER_ID_HEADER);
  const userId = verifiedUserIdOf(req);
  if (userId) proxyReq.setHeader(USER_ID_HEADER, userId);
}
