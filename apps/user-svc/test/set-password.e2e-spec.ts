import 'reflect-metadata';

import { randomUUID } from 'node:crypto';

import { ErrorResponse } from '@echo-lingo/contracts';
import request from 'supertest';

import { cookiePair, createTestApp, refreshCookieOf } from './support/test-app';
import type { TestApp } from './support/test-app';
import { TEST_ENV } from './support/test-env';

// T048 (User Story 4, FR-027): a signed-in learner sets a new password; this session survives.

describe('POST /users/me/password', () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  afterAll(() => testApp.close());

  const http = () => request(testApp.app.getHttpServer());
  const setPassword = (id: string, body: object) =>
    http().post('/users/me/password').set('x-user-id', id).send(body);

  async function signUp() {
    const email = `pw-${randomUUID().slice(0, 8)}@example.com`;
    const res = await http()
      .post('/auth/register')
      .send({ email, password: 'old-password-1' })
      .expect(201);
    return {
      id: res.body.user.id as string,
      email,
      cookie: cookiePair(refreshCookieOf(res.headers)),
    };
  }

  it('mismatch, too short or missing confirmation → 400 VALIDATION_FAILED, old password still works', async () => {
    const { id, email } = await signUp();
    for (const body of [
      { newPassword: 'new-password-1', confirmPassword: 'new-password-2' },
      { newPassword: 'short', confirmPassword: 'short' },
      { newPassword: 'new-password-1' },
    ]) {
      const res = await setPassword(id, body).expect(400);
      expect(ErrorResponse.parse(res.body).code).toBe('VALIDATION_FAILED');
    }
    await http().post('/auth/login').send({ email, password: 'old-password-1' }).expect(200);
  });

  it('success → 204; this session stays valid; the new password signs in, the old one does not', async () => {
    const { id, email, cookie } = await signUp();
    await setPassword(id, {
      newPassword: 'new-password-1',
      confirmPassword: 'new-password-1',
    }).expect(204);

    await http()
      .post('/auth/refresh')
      .set('origin', TEST_ENV.WEB_ORIGIN)
      .set('cookie', cookie)
      .expect(200);
    await http().post('/auth/login').send({ email, password: 'new-password-1' }).expect(200);
    await http().post('/auth/login').send({ email, password: 'old-password-1' }).expect(401);

    const user = testApp.store.users.get(id);
    expect(user?.passwordChangedAt).toBeInstanceOf(Date);
    expect(JSON.stringify(testApp.logLines)).not.toContain('new-password-1');
  });

  it('401 without the gateway-set learner id', async () => {
    await http()
      .post('/users/me/password')
      .send({ newPassword: 'new-password-1', confirmPassword: 'new-password-1' })
      .expect(401);
  });
});
