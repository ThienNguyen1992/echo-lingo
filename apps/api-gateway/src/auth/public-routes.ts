/**
 * Routes reachable without an access token (specs/002 contracts/auth-api.md): the health
 * reports and the auth endpoints (register, login, refresh, logout, Google sign-in). Every other
 * `/api/*` route needs `Authorization: Bearer <accessToken>`. CORS preflights carry no token.
 */
export const PUBLIC_PREFIXES: readonly string[] = ['/api/health', '/api/auth'];

/** The path of a request URL, without the query. */
export function pathOf(url: string): string {
  const queryStart = url.indexOf('?');
  return queryStart === -1 ? url : url.slice(0, queryStart);
}

const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);

/** True when the request needs a valid access token. */
export function requiresAuth(method: string | undefined, url: string): boolean {
  if (method === 'OPTIONS') return false;
  const path = pathOf(url);
  // Only the public API is protected; the gateway's own /health and unknown paths are not.
  if (!under(path, '/api')) return false;
  return !PUBLIC_PREFIXES.some((prefix) => under(path, prefix));
}
