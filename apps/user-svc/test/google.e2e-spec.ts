import 'reflect-metadata';

import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

import { AuthResponse } from '@echo-lingo/contracts';
import request from 'supertest';

import type { InMemoryStore } from './support/in-memory-repositories';
import { cookiePair, createTestApp, refreshCookieOf } from './support/test-app';
import type { TestApp } from './support/test-app';
import { TEST_ENV } from './support/test-env';

// T056 (User Story 6, FR-021–FR-024, SC-010, SC-011): Google sign-in through the real HTTP stack
// of user-svc, with `oauth2-mock-server` as the OpenID provider (no call to Google). The provider
// runs in its own process (support/mock-oidc-provider.mjs).

const WEB = TEST_ENV.WEB_ORIGIN;
const PASSWORD = 'mat-khau-cu-123';

interface MockProvider {
  issuer: string;
  /** Claims the provider adds to the next ID tokens (on top of iss/aud/exp/nonce). */
  setClaims(claims: Record<string, unknown>): Promise<void>;
  stop(): void;
}

async function startMockProvider(): Promise<MockProvider> {
  const child: ChildProcess = spawn(
    process.execPath,
    [join(__dirname, 'support', 'mock-oidc-provider.mjs')],
    { stdio: ['pipe', 'pipe', 'inherit'] },
  );
  if (!child.stdout) throw new Error('no stdout from the mock provider');
  const lines = createInterface({ input: child.stdout });
  const [line] = (await once(lines, 'line')) as [string];
  const { issuer, control } = JSON.parse(line) as { issuer: string; control: string };
  return {
    issuer,
    async setClaims(claims) {
      const res = await fetch(`${control}/claims`, { method: 'PUT', body: JSON.stringify(claims) });
      if (res.status !== 204) throw new Error(`mock provider answered ${res.status}`);
    },
    stop: () => child.kill(),
  };
}

const LAN = {
  sub: 'google-sub-lan',
  email: 'lan@gmail.com',
  email_verified: true,
  name: 'Lan Nguyen',
  picture: 'https://lh3.googleusercontent.com/a/lan',
};

describe('GET /auth/google/start and /auth/google/callback', () => {
  let provider: MockProvider;
  let testApp: TestApp;
  let store: InMemoryStore;

  beforeAll(async () => {
    provider = await startMockProvider();
    testApp = await createTestApp({ GOOGLE_ISSUER: provider.issuer });
    ({ store } = testApp);
  });

  afterAll(async () => {
    await testApp?.close();
    provider?.stop();
  });

  beforeEach(() => provider.setClaims(LAN));
  const withClaims = (claims: Record<string, unknown>) => provider.setClaims({ ...LAN, ...claims });

  const http = () => request(testApp.app.getHttpServer());

  /** `start` → the provider's authorize endpoint → the callback URL it sends the browser to. */
  async function startSignIn(returnTo = '/talk') {
    const start = await http().get('/auth/google/start').query({ returnTo }).expect(302);
    const oidcCookie = ([] as string[])
      .concat(start.headers['set-cookie'] ?? [])
      .find((c) => c.startsWith('el_oidc='));
    const authorize = await fetch(start.headers['location'] as string, { redirect: 'manual' });
    const callback = new URL(authorize.headers.get('location') as string);
    return { start, oidcCookie, callback };
  }

  const callback = (url: URL, oidcCookie: string | undefined) =>
    http()
      .get(`/auth/google/callback${url.search}`)
      .set('Cookie', cookiePair(oidcCookie))
      .expect(302);

  /** The web page the browser ends on, as a URL. */
  const webTarget = (res: request.Response) => new URL(res.headers['location'] as string);

  async function signInWithGoogle(returnTo?: string) {
    const { oidcCookie, callback: url } = await startSignIn(returnTo);
    const res = await callback(url, oidcCookie);
    return { res, target: webTarget(res), url, oidcCookie };
  }

  it('start: redirects to the provider with PKCE S256, state and nonce, and sets el_oidc', async () => {
    const { start, oidcCookie } = await startSignIn();
    const authorize = new URL(start.headers['location'] as string);
    expect(authorize.origin).toBe(new URL(provider.issuer).origin);
    expect(Object.fromEntries(authorize.searchParams)).toMatchObject({
      client_id: TEST_ENV.GOOGLE_CLIENT_ID,
      redirect_uri: TEST_ENV.GOOGLE_REDIRECT_URI,
      response_type: 'code',
      scope: 'openid email profile',
      code_challenge_method: 'S256',
    });
    expect(authorize.searchParams.get('state')).toBeTruthy();
    expect(authorize.searchParams.get('nonce')).toBeTruthy();
    expect(oidcCookie).toMatch(/HttpOnly/i);
    expect(oidcCookie).toMatch(/Path=\/api\/auth\/google/);
    expect(oidcCookie).toMatch(/SameSite=Lax/i);
    expect(start.headers['cache-control']).toBe('no-store');
  });

  it('callback: creates the account, sets el_rt and sends the browser back without a token', async () => {
    const { res, target } = await signInWithGoogle('/talk');
    expect(`${target.origin}${target.pathname}`).toBe(`${WEB}/auth/callback`);
    expect(Object.fromEntries(target.searchParams)).toEqual({
      result: 'created',
      returnTo: '/talk',
    });
    const rt = refreshCookieOf(res.headers);
    expect(rt).toBeDefined();
    expect(res.headers['location']).not.toContain(cookiePair(rt).split('=')[1]);
    expect(
      ([] as string[]).concat(res.headers['set-cookie'] ?? []).some((c) => /^el_oidc=;/.test(c)),
    ).toBe(true);

    const session = await http()
      .post('/auth/refresh')
      .set('Origin', WEB)
      .set('Cookie', cookiePair(rt))
      .expect(200);
    const { user } = AuthResponse.parse(session.body);
    expect(user).toMatchObject({
      email: 'lan@gmail.com',
      emailVerified: true,
      hasPassword: false,
      linkedProviders: ['google'],
      profile: { displayName: 'Lan Nguyen', onboardingCompleted: false },
    });
  });

  it('signs in to the same account the next time', async () => {
    const before = store.users.size;
    const { target } = await signInWithGoogle('/history');
    expect(target.searchParams.get('result')).toBe('signed_in');
    expect(store.users.size).toBe(before);
  });

  it('drops an absolute returnTo (open-redirect guard)', async () => {
    const { target } = await signInWithGoogle('https://evil.example/steal');
    expect(target.searchParams.get('result')).toBe('signed_in');
    expect(target.searchParams.has('returnTo')).toBe(false);
  });

  it('refuses a replayed callback', async () => {
    const { url, oidcCookie, target } = await signInWithGoogle();
    expect(target.searchParams.get('result')).toBe('signed_in');
    const replay = await callback(url, oidcCookie);
    expect(webTarget(replay).searchParams.get('error')).toBe('OIDC_STATE_INVALID');
    expect(refreshCookieOf(replay.headers)).toBeUndefined();
  });

  it('refuses a callback without the el_oidc cookie, or with another state', async () => {
    const { callback: url, oidcCookie } = await startSignIn();
    const noCookie = await callback(url, undefined);
    expect(webTarget(noCookie).searchParams.get('error')).toBe('OIDC_STATE_INVALID');
    const forged = new URL(url);
    forged.searchParams.set('state', 'forged-state-'.padEnd(43, 'x'));
    const wrongState = await callback(forged, oidcCookie);
    expect(webTarget(wrongState).searchParams.get('error')).toBe('OIDC_STATE_INVALID');
  });

  it('refuses an email Google has not verified', async () => {
    await withClaims({ sub: 'google-sub-unverified', email: 'x@gmail.com', email_verified: false });
    const { res, target } = await signInWithGoogle();
    expect(target.searchParams.get('error')).toBe('GOOGLE_EMAIL_UNVERIFIED');
    expect(refreshCookieOf(res.headers)).toBeUndefined();
  });

  it.each([
    ['a wrong nonce', { nonce: 'not-the-nonce-of-this-sign-in' }],
    ['another audience', { aud: 'someone-elses-client' }],
    ['an expired ID token', { exp: Math.floor(Date.now() / 1000) - 3600 }],
    ['another issuer', { iss: 'https://evil.example' }],
  ])('refuses an ID token with %s', async (_case, bad) => {
    await withClaims(bad);
    const { res, target } = await signInWithGoogle();
    expect(target.searchParams.get('error')).toBe('OIDC_STATE_INVALID');
    expect(refreshCookieOf(res.headers)).toBeUndefined();
  });

  it('reports a cancel on the Google screen as CANCELLED', async () => {
    const { callback: url, oidcCookie } = await startSignIn();
    const cancelled = new URL(TEST_ENV.GOOGLE_REDIRECT_URI);
    cancelled.searchParams.set('error', 'access_denied');
    cancelled.searchParams.set('state', url.searchParams.get('state') as string);
    const res = await callback(cancelled, oidcCookie);
    expect(webTarget(res).searchParams.get('error')).toBe('CANCELLED');
  });

  it('links a password account: the other browser is signed out and the old password fails', async () => {
    const email = 'minh@gmail.com';
    await http().post('/auth/register').send({ email, password: PASSWORD }).expect(201);
    const otherBrowser = await http()
      .post('/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);

    await withClaims({ sub: 'google-sub-minh', email, name: 'Minh Tran' });
    const { res, target } = await signInWithGoogle();
    expect(target.searchParams.get('result')).toBe('linked');

    // The other browser refreshes on its own: its session is simply over (not a reuse alarm,
    // which would also end the session that was just started).
    const other = await http()
      .post('/auth/refresh')
      .set('Origin', WEB)
      .set('Cookie', cookiePair(refreshCookieOf(otherBrowser.headers)))
      .expect(401);
    expect((other.body as { code: string }).code).toBe('SESSION_EXPIRED');
    const oldPassword = await http()
      .post('/auth/login')
      .send({ email, password: PASSWORD })
      .expect(401);
    expect((oldPassword.body as { code: string }).code).toBe('INVALID_CREDENTIALS');

    const mine = await http()
      .post('/auth/refresh')
      .set('Origin', WEB)
      .set('Cookie', cookiePair(refreshCookieOf(res.headers)))
      .expect(200);
    expect(AuthResponse.parse(mine.body).user).toMatchObject({
      email,
      emailVerified: true,
      hasPassword: false,
      linkedProviders: ['google'],
      profile: { displayName: 'Minh Tran' },
    });
  });

  it('refuses an email that is linked to a different Google account', async () => {
    await withClaims({ sub: 'google-sub-impostor', email: 'lan@gmail.com' });
    const { res, target } = await signInWithGoogle();
    expect(target.searchParams.get('error')).toBe('GOOGLE_IDENTITY_CONFLICT');
    expect(refreshCookieOf(res.headers)).toBeUndefined();
  });
});

describe('Google is unreachable', () => {
  let testApp: TestApp;

  beforeAll(async () => {
    // Nothing listens on port 9: discovery fails at once.
    testApp = await createTestApp({ GOOGLE_ISSUER: 'http://127.0.0.1:9' });
  });

  afterAll(() => testApp.close());

  it('start sends the browser to the web page with GOOGLE_UNAVAILABLE', async () => {
    const res = await request(testApp.app.getHttpServer()).get('/auth/google/start').expect(302);
    const target = new URL(res.headers['location'] as string);
    expect(`${target.origin}${target.pathname}`).toBe(`${WEB}/auth/callback`);
    expect(target.searchParams.get('error')).toBe('GOOGLE_UNAVAILABLE');
  });
});
