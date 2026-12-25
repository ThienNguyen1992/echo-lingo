import type { JwtAuthGuard } from '../auth/jwt-auth.guard';

/** What the handshake of a conversation socket carries (contracts/conversation-api.md). */
export interface HandshakeAuth {
  token?: unknown;
}

/** Who a verified handshake belongs to, and when its token stops being valid (epoch seconds). */
export interface SocketIdentity {
  userId: string;
  expiresAt: number;
}

/**
 * Verifies `auth.token` of a Socket.IO handshake with the same rules as the REST routes
 * (JwtAuthGuard: EdDSA, issuer, audience, expiry) and returns the learner id and the token's
 * expiry, or undefined.
 */
export async function authenticateSocket(
  verifier: Pick<JwtAuthGuard, 'verify'>,
  auth: HandshakeAuth | undefined,
): Promise<SocketIdentity | undefined> {
  const token = typeof auth?.token === 'string' ? auth.token : undefined;
  if (!token) return undefined;
  const claims = await verifier.verify(`Bearer ${token}`);
  return claims ? { userId: claims.sub, expiresAt: claims.exp } : undefined;
}

/** True once the token of a live socket has expired (an open socket outlives its 15-minute token). */
export function tokenExpired(
  identity: Pick<SocketIdentity, 'expiresAt'>,
  now = Date.now(),
): boolean {
  return identity.expiresAt * 1000 <= now;
}
