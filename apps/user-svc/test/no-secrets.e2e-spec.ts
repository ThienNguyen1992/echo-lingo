import 'reflect-metadata';

import { AuthResponse } from '@echo-lingo/contracts';
import request from 'supertest';

import type { InMemoryStore } from './support/in-memory-repositories';
import { startMockProvider } from './support/mock-provider';
import type { MockProvider } from './support/mock-provider';
import { cookiePair, createTestApp, refreshCookieOf } from './support/test-app';
import type { TestApp } from './support/test-app';
import { TEST_ENV } from './support/test-env';

// T068 (SC-006, constitution Principle VIII) and T067: every account flow runs once, then no log
// line and no stored row may contain a password, a token, a Google code or the OIDC cookie — and
// each event leaves one audit line with the request id and (when known) the user id only.

const WEB = TEST_ENV.WEB_ORIGIN;
const EMAIL = 'secret-check@example.com';
const PASSWORD = 'mat-khau-bi-mat-111';
const WRONG_PASSWORD = 'mat-khau-sai-222';
const NEW_PASSWORD = 'mat-khau-moi-333';

interface AuditLine {
  audit: string;
  userId?: string;
  reason?: string;
  requestId?: string;
}

describe('no secrets in logs or rows; audit lines for account events', () => {
  let provider: MockProvider;
  let testApp: TestApp;
  let store: InMemoryStore;
  /** Every secret value that went over the wire during the flows. */
  const secrets: string[] = [PASSWORD, WRONG_PASSWORD, NEW_PASSWORD];
  let userId = '';

  const http = () => request(testApp.app.getHttpServer());
  const keep = (...values: (string | undefined | null)[]) => {
    for (const v of values) if (v) secrets.push(v);
  };
  const cookieValue = (setCookie: string | undefined) => cookiePair(setCookie).split('=')[1];
  const audits = (): AuditLine[] =>
    testApp.logLines
      .map((line) => JSON.parse(line) as Partial<AuditLine>)
      .filter((line): line is AuditLine => typeof line.audit === 'string');

  beforeAll(async () => {
    provider = await startMockProvider();
    testApp = await createTestApp({ GOOGLE_ISSUER: provider.issuer });
    ({ store } = testApp);

    // Register, a failed login, a login, a refresh, a new password, a logout.
    const reg = await http().post('/auth/register').send({ email: EMAIL, password: PASSWORD });
    const registered = AuthResponse.parse(reg.body);
    userId = registered.user.id;
    keep(registered.accessToken, cookieValue(refreshCookieOf(reg.headers)));
    await http().post('/auth/login').send({ email: EMAIL, password: WRONG_PASSWORD }).expect(401);
    const login = await http()
      .post('/auth/login')
      .send({ email: EMAIL, password: PASSWORD })
      .expect(200);
    const rt = refreshCookieOf(login.headers);
    keep(AuthResponse.parse(login.body).accessToken, cookieValue(rt));
    const refreshed = await http()
      .post('/auth/refresh')
      .set('Origin', WEB)
      .set('Cookie', cookiePair(rt))
      .expect(200);
    keep(
      AuthResponse.parse(refreshed.body).accessToken,
      cookieValue(refreshCookieOf(refreshed.headers)),
    );
    await http()
      .post('/users/me/password')
      .set('x-user-id', userId)
      .send({ newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD })
      .expect(204);
    await http()
      .post('/auth/logout')
      .set('Origin', WEB)
      .set('Cookie', cookiePair(refreshCookieOf(refreshed.headers)))
      .expect(204);
    // Replaying the logged-out cookie: reuse.
    await http()
      .post('/auth/refresh')
      .set('Origin', WEB)
      .set('Cookie', cookiePair(refreshCookieOf(refreshed.headers)))
      .expect(401);

    // Google: link the same email.
    await provider.setClaims({ sub: 'secret-check-sub', email: EMAIL, email_verified: true });
    const start = await http().get('/auth/google/start').expect(302);
    const oidc = ([] as string[])
      .concat(start.headers['set-cookie'] ?? [])
      .find((c) => c.startsWith('el_oidc='));
    const authorize = await fetch(start.headers['location'] as string, { redirect: 'manual' });
    const callbackUrl = new URL(authorize.headers.get('location') as string);
    keep(cookieValue(oidc), callbackUrl.searchParams.get('code'));
    const callback = await http()
      .get(`/auth/google/callback${callbackUrl.search}`)
      .set('Cookie', cookiePair(oidc))
      .expect(302);
    expect(new URL(callback.headers['location'] as string).searchParams.get('result')).toBe(
      'linked',
    );
    keep(cookieValue(refreshCookieOf(callback.headers)));
  });

  afterAll(async () => {
    await testApp?.close();
    provider?.stop();
  });

  it('no log line contains a password, token, code or cookie value', () => {
    const logs = testApp.logLines.join('\n');
    expect(testApp.logLines.length).toBeGreaterThan(10);
    for (const secret of secrets) expect(logs).not.toContain(secret);
  });

  it('no stored row contains a password or a raw token', () => {
    const rows = JSON.stringify({
      users: [...store.users.values()],
      profiles: [...store.profiles.values()],
      tokens: [...store.tokens.values()],
      identities: [...store.identities.values()],
    });
    for (const secret of secrets) expect(rows).not.toContain(secret);
    expect([...store.tokens.values()].every((t) => /^[0-9a-f]{64}$/.test(t.tokenHash))).toBe(true);
  });

  it('records one audit line per account event, with the request id and the user id only', () => {
    const events = audits();
    expect(events.map((e) => e.audit)).toEqual([
      'register',
      'login.failure',
      'login.success',
      'logout',
      'refresh.reuse',
      'google.linked',
    ]);
    for (const event of events) {
      expect(event.requestId).toEqual(expect.any(String));
      expect(JSON.stringify(event)).not.toContain(EMAIL);
    }
    const failure = events.find((e) => e.audit === 'login.failure');
    expect(failure).not.toHaveProperty('userId');
    expect(failure?.reason).toBe('INVALID_CREDENTIALS');
    expect(
      events.filter((e) => e.audit !== 'login.failure').every((e) => e.userId === userId),
    ).toBe(true);
  });

  it('a refused Google sign-in is audited with its code only', async () => {
    const res = await http().get('/auth/google/callback?state=forged&code=x').expect(302);
    expect(new URL(res.headers['location'] as string).searchParams.get('error')).toBe(
      'OIDC_STATE_INVALID',
    );
    expect(audits().at(-1)).toMatchObject({
      audit: 'google.refused',
      reason: 'OIDC_STATE_INVALID',
    });
  });
});
