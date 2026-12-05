import 'reflect-metadata';

import { randomUUID } from 'node:crypto';

import { ErrorResponse, Me } from '@echo-lingo/contracts';
import request from 'supertest';

import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T034 (User Story 5): a learner only ever reaches their own data. The gateway sets x-user-id
// from the verified token (apps/api-gateway/test/auth.e2e-spec.ts); here we play the gateway.

describe('learner isolation (US5)', () => {
  let testApp: TestApp;
  let learnerA: { id: string; email: string };
  let learnerB: { id: string; email: string };

  const http = () => request(testApp.app.getHttpServer());
  const codeOf = (res: request.Response) => ErrorResponse.parse(res.body).code;

  async function signUp(name: string) {
    const email = `${name}-${randomUUID().slice(0, 8)}@example.com`;
    const res = await http()
      .post('/auth/register')
      .send({ email, password: 'password-123' })
      .expect(201);
    return { id: res.body.user.id as string, email };
  }

  beforeAll(async () => {
    testApp = await createTestApp();
    learnerA = await signUp('a');
    learnerB = await signUp('b');
  });

  afterAll(() => testApp.close());

  it("GET /users/me answers the token's learner only, never cached", async () => {
    const res = await http().get('/users/me').set('x-user-id', learnerA.id).expect(200);
    expect(Me.parse(res.body)).toMatchObject({ id: learnerA.id, email: learnerA.email });
    expect(res.headers['cache-control']).toBe('no-store');

    const b = await http().get('/users/me').set('x-user-id', learnerB.id).expect(200);
    expect(Me.parse(b.body).id).toBe(learnerB.id);
  });

  it('learner A cannot name learner B anywhere: no route takes a user id', async () => {
    // Query strings and paths with B's id are ignored or unknown.
    const query = await http()
      .get(`/users/me?userId=${learnerB.id}&id=${learnerB.id}`)
      .set('x-user-id', learnerA.id)
      .expect(200);
    expect(Me.parse(query.body).id).toBe(learnerA.id);

    for (const path of [`/users/${learnerB.id}`, `/users/${learnerB.id}/profile`]) {
      expect(codeOf(await http().get(path).set('x-user-id', learnerA.id).expect(404))).toBe(
        'NOT_FOUND',
      );
      expect(
        codeOf(
          await http()
            .patch(path)
            .set('x-user-id', learnerA.id)
            .send({ displayName: 'hijacked' })
            .expect(404),
        ),
      ).toBe('NOT_FOUND');
    }
    const b = await http().get('/users/me').set('x-user-id', learnerB.id).expect(200);
    expect(Me.parse(b.body).profile.displayName).not.toBe('hijacked');
  });

  it('401 UNAUTHENTICATED without a gateway-set id, with a malformed one, or an unknown learner', async () => {
    expect(codeOf(await http().get('/users/me').expect(401))).toBe('UNAUTHENTICATED');
    for (const id of ['someone-else', randomUUID()]) {
      const res = await http().get('/users/me').set('x-user-id', id).expect(401);
      expect(codeOf(res)).toBe('UNAUTHENTICATED');
    }
  });

  it("PATCH /users/me changes the token's learner only; a user id in the body is refused", async () => {
    const own = await http()
      .patch('/users/me')
      .set('x-user-id', learnerA.id)
      .send({ displayName: 'Chỉ của A' })
      .expect(200);
    expect(Me.parse(own.body)).toMatchObject({
      id: learnerA.id,
      profile: { displayName: 'Chỉ của A' },
    });

    for (const body of [{ id: learnerB.id }, { userId: learnerB.id, displayName: 'hijacked' }]) {
      const res = await http()
        .patch('/users/me')
        .set('x-user-id', learnerA.id)
        .send(body)
        .expect(400);
      expect(codeOf(res)).toBe('VALIDATION_FAILED');
    }
    const b = await http().get('/users/me').set('x-user-id', learnerB.id).expect(200);
    expect(Me.parse(b.body).profile.displayName).not.toMatch(/Chỉ của A|hijacked/);
  });

  it('never returns secrets in Me', async () => {
    const res = await http().get('/users/me').set('x-user-id', learnerA.id).expect(200);
    const text = JSON.stringify(res.body);
    expect(text).not.toMatch(/passwordHash|tokenHash|argon2/);
  });
});
