import 'reflect-metadata';

import { AuthResponse, ErrorResponse } from '@echo-lingo/contracts';
import request from 'supertest';

import { cookiePair, createTestApp, refreshCookieOf } from './support/test-app';
import type { TestApp } from './support/test-app';
import { TEST_ENV } from './support/test-env';

// T025 (User Story 2): stay signed in (refresh rotates el_rt) and sign out.

const ORIGIN = TEST_ENV.WEB_ORIGIN;

describe('POST /auth/refresh and /auth/logout', () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  afterAll(() => testApp.close());

  const http = () => request(testApp.app.getHttpServer());
  const refresh = (cookie: string, origin = ORIGIN) =>
    http().post('/auth/refresh').set('origin', origin).set('cookie', cookie);
  const logout = (cookie: string, origin = ORIGIN) =>
    http().post('/auth/logout').set('origin', origin).set('cookie', cookie);
  const codeOf = (res: request.Response) => ErrorResponse.parse(res.body).code;

  /** A fresh learner; returns the `el_rt=…` pair of its first session. */
  async function signUp(): Promise<{ cookie: string; userId: string }> {
    const res = await http()
      .post('/auth/register')
      .send({
        email: `s-${Math.random().toString(36).slice(2)}@example.com`,
        password: 'password-123',
      })
      .expect(201);
    return { cookie: cookiePair(refreshCookieOf(res.headers)), userId: res.body.user.id as string };
  }

  it('refresh: 200 with a new access token and a rotated cookie (reload keeps the session)', async () => {
    const { cookie, userId } = await signUp();
    const res = await refresh(cookie).expect(200);
    const body = AuthResponse.parse(res.body);
    expect(body.user.id).toBe(userId);
    expect(res.headers['cache-control']).toBe('no-store');

    const rotated = refreshCookieOf(res.headers);
    expect(rotated).toMatch(/HttpOnly/);
    expect(rotated).toMatch(/Path=\/api\/auth/);
    expect(rotated).toMatch(/Max-Age=604800/);
    expect(cookiePair(rotated)).not.toBe(cookie);

    // The rotated cookie keeps working, again and again.
    const again = await refresh(cookiePair(rotated)).expect(200);
    expect(AuthResponse.parse(again.body).user.id).toBe(userId);
  });

  it('logout: 204, clears the cookie, and the old cookie is refused afterwards (401)', async () => {
    const { cookie } = await signUp();
    const res = await logout(cookie).expect(204);
    const cleared = refreshCookieOf(res.headers);
    expect(cleared).toMatch(/^el_rt=;/);
    expect(cleared).toMatch(/Expires=Thu, 01 Jan 1970/);
    expect(cleared).toMatch(/Path=\/api\/auth/);

    const after = await refresh(cookie).expect(401);
    expect(codeOf(after)).toBe('SESSION_REUSED');
  });

  it('logout with an expired, unknown or missing cookie still answers 204', async () => {
    const { cookie, userId } = await signUp();
    for (const token of testApp.store.tokens.values()) {
      if (token.userId === userId) {
        testApp.store.tokens.set(token.id, { ...token, expiresAt: new Date(Date.now() - 1000) });
      }
    }
    await logout(cookie).expect(204);
    await logout('el_rt=never-issued').expect(204);
    await http().post('/auth/logout').set('origin', ORIGIN).expect(204);
  });

  it('refresh with an expired or missing cookie: 401 SESSION_EXPIRED and the cookie is dropped', async () => {
    const { cookie, userId } = await signUp();
    for (const token of testApp.store.tokens.values()) {
      if (token.userId === userId) {
        testApp.store.tokens.set(token.id, { ...token, expiresAt: new Date(Date.now() - 1000) });
      }
    }
    const expired = await refresh(cookie).expect(401);
    expect(codeOf(expired)).toBe('SESSION_EXPIRED');
    expect(refreshCookieOf(expired.headers)).toMatch(/^el_rt=;/);

    const missing = await http().post('/auth/refresh').set('origin', ORIGIN).expect(401);
    expect(codeOf(missing)).toBe('SESSION_EXPIRED');
  });

  it('replaying an already rotated cookie signs out every session: 401 SESSION_REUSED', async () => {
    const { cookie } = await signUp();
    const rotated = cookiePair(refreshCookieOf((await refresh(cookie).expect(200)).headers));
    expect(codeOf(await refresh(cookie).expect(401))).toBe('SESSION_REUSED');
    expect(codeOf(await refresh(rotated).expect(401))).toBe('SESSION_REUSED');
  });

  it.each([
    ['a foreign Origin', 'https://evil.example'],
    ['no Origin', undefined],
  ])('refuses refresh and logout from %s: 403 ORIGIN_NOT_ALLOWED', async (_label, origin) => {
    const { cookie } = await signUp();
    for (const path of ['/auth/refresh', '/auth/logout']) {
      const req = http().post(path).set('cookie', cookie);
      const res = await (origin ? req.set('origin', origin) : req).expect(403);
      expect(codeOf(res)).toBe('ORIGIN_NOT_ALLOWED');
    }
    // Nothing happened to the session.
    await refresh(cookie).expect(200);
  });

  it('never logs the refresh token', async () => {
    const { cookie } = await signUp();
    await refresh(cookie).expect(200);
    const token = cookie.slice('el_rt='.length);
    expect(testApp.logLines.join('')).toContain('/auth/refresh');
    expect(testApp.logLines.join('')).not.toContain(token);
  });
});
