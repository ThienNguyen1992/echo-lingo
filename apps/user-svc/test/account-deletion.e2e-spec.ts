import { AuthResponse, ErrorResponse, REFRESH_COOKIE } from '@echo-lingo/contracts';
import request from 'supertest';

import { Email } from '../src/domain/email';
import { UserRepository } from '../src/persistence/user.repository';

import { cookiePair, createTestApp, refreshCookieOf } from './support/test-app';
import type { TestApp } from './support/test-app';

// T005 (feature 015): DELETE /users/me through the real HTTP stack of user-svc (validation, error
// filter, cookies, logs). Repositories are in memory; the cascade is checked in the int spec.

const PASSWORD = 'mat-khau-bi-mat-123';

describe('DELETE /users/me', () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp();
  });
  afterAll(() => testApp.close());

  const http = () => request(testApp.app.getHttpServer());
  const remove = (id: string | undefined, body?: object) => {
    const req = http().delete('/users/me');
    if (id) void req.set('x-user-id', id);
    return body === undefined ? req : req.send(body);
  };

  async function register(email: string) {
    const res = await http().post('/auth/register').send({ email, password: PASSWORD }).expect(201);
    return { body: AuthResponse.parse(res.body), cookie: cookiePair(refreshCookieOf(res.headers)) };
  }

  it('deletes with the right password: 204, the refresh cookie is cleared, one event is stored', async () => {
    const { body } = await register('xoa.mot@example.com');
    const before = testApp.store.outbox.length;

    const res = await remove(body.user.id, { password: PASSWORD }).expect(204);

    expect(res.text).toBe('');
    const cleared = refreshCookieOf(res.headers);
    expect(cleared).toContain(`${REFRESH_COOKIE}=;`);
    expect(testApp.store.users.has(body.user.id)).toBe(false);
    expect(testApp.store.outbox).toHaveLength(before + 1);
  });

  it('publishes the stored event through the relay', async () => {
    const { body } = await register('xoa.hai@example.com');
    const before = testApp.events.published.length;

    await remove(body.user.id, { password: PASSWORD }).expect(204);
    await testApp.relay.kick();

    const sent = testApp.events.published.slice(before);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ type: 'user.deleted', payload: { userId: body.user.id } });
  });

  it('deletes a Google-only account with its own e-mail', async () => {
    const created = await testApp.app.get(UserRepository).create({
      email: Email.parse('xoa.google@example.com'),
      passwordHash: null,
      emailVerified: true,
      displayName: 'Google',
    });

    await remove(created.id, { confirmEmail: 'Xoa.Google@example.com' }).expect(204);

    expect(testApp.store.users.has(created.id)).toBe(false);
  });

  it.each([
    ['no field', {}],
    ['both fields', { password: PASSWORD, confirmEmail: 'a@b.co' }],
    ['an unknown field', { password: PASSWORD, extra: true }],
    ['an empty password', { password: '' }],
  ])('%s → 400 VALIDATION_FAILED and nothing is deleted', async (_name, payload) => {
    const { body } = await register(`xoa.${_name.replace(/\W+/g, '')}@example.com`);

    const res = await remove(body.user.id, payload).expect(400);

    expect(ErrorResponse.parse(res.body).code).toBe('VALIDATION_FAILED');
    expect(testApp.store.users.has(body.user.id)).toBe(true);
  });

  it('without a body → 400', async () => {
    const { body } = await register('xoa.khongbody@example.com');
    await remove(body.user.id).expect(400);
    expect(testApp.store.users.has(body.user.id)).toBe(true);
  });

  it('without the learner header → 401', async () => {
    const res = await remove(undefined, { password: PASSWORD }).expect(401);
    expect(ErrorResponse.parse(res.body).code).toBe('UNAUTHENTICATED');
  });

  it('a wrong confirmation → 403 ACCOUNT_CONFIRMATION_INVALID, account and sign-in intact', async () => {
    const { body } = await register('xoa.sai@example.com');

    const res = await remove(body.user.id, { password: 'sai-mat-khau' }).expect(403);

    expect(ErrorResponse.parse(res.body).code).toBe('ACCOUNT_CONFIRMATION_INVALID');
    expect(testApp.store.users.has(body.user.id)).toBe(true);
    await http()
      .post('/auth/login')
      .send({ email: 'xoa.sai@example.com', password: PASSWORD })
      .expect(200);
  });

  it('a second delete after success → 401, and the old refresh cookie fails', async () => {
    const { body, cookie } = await register('xoa.lan2@example.com');
    await remove(body.user.id, { password: PASSWORD }).expect(204);

    const again = await remove(body.user.id, { password: PASSWORD }).expect(401);
    expect(ErrorResponse.parse(again.body).code).toBe('UNAUTHENTICATED');

    await http()
      .post('/auth/refresh')
      .set('Cookie', cookie)
      .set('Origin', 'http://localhost:3000')
      .expect(401);
    await http()
      .post('/auth/login')
      .send({ email: 'xoa.lan2@example.com', password: PASSWORD })
      .expect(401);
  });

  it('frees the e-mail: it registers again as a new, empty account (FR-010, SC-004)', async () => {
    const first = await register('xoa.dangkylai@example.com');
    await remove(first.body.user.id, { password: PASSWORD }).expect(204);

    const second = await register('xoa.dangkylai@example.com');

    expect(second.body.user.id).not.toBe(first.body.user.id);
    expect(second.body.user.profile).toMatchObject({
      cefrLevel: null,
      goals: [],
      onboardingCompleted: false,
    });
  });

  it('never logs the password or the e-mail (SC-006)', async () => {
    const secret = 'mat-khau-chi-de-kiem-log-987';
    const email = 'xoa.kiemlog@example.com';
    const res = await http().post('/auth/register').send({ email, password: secret }).expect(201);
    const id = AuthResponse.parse(res.body).user.id;
    const start = testApp.logLines.length;

    await remove(id, { password: 'sai-roi-nhe' }).expect(403);
    await remove(id, { password: secret }).expect(204);

    const lines = testApp.logLines.slice(start).join('\n');
    expect(lines).not.toContain(secret);
    expect(lines).not.toContain('sai-roi-nhe');
    expect(lines).not.toContain(email);
  });
});
