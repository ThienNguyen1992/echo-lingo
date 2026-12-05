import type { JwtAuthGuard } from '../auth/jwt-auth.guard';

/** What the handshake of a conversation socket carries (contracts/conversation-api.md). */
export interface HandshakeAuth {
  token?: unknown;
}

/**
 * Verifies `auth.token` of a Socket.IO handshake with the same rules as the REST routes
 * (JwtAuthGuard: EdDSA, issuer, audience, expiry) and returns the learner id, or undefined.
 */
export async function authenticateSocket(
  verifier: Pick<JwtAuthGuard, 'verify'>,
  auth: HandshakeAuth | undefined,
): Promise<string | undefined> {
  const token = typeof auth?.token === 'string' ? auth.token : undefined;
  if (!token) return undefined;
  const claims = await verifier.verify(`Bearer ${token}`);
  return claims?.sub;
}
