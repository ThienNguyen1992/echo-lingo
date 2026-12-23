import 'reflect-metadata';

import { randomUUID } from 'node:crypto';

import { ErrorResponse, Me } from '@echo-lingo/contracts';
import request from 'supertest';

import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T015 (feature 016): the partner remembers nothing until the learner said yes (FR-001, FR-002).

describe('profile: memoryEnabled', () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  afterAll(() => testApp.close());

  const http = () => request(testApp.app.getHttpServer());
  const setting = async (id: string) =>
    Me.parse((await http().get('/users/me').set('x-user-id', id).expect(200)).body).profile
      .memoryEnabled;
  const patch = (id: string, body: object) =>
    http().patch('/users/me').set('x-user-id', id).send(body);
  const register = async (): Promise<string> => {
    const res = await http()
      .post('/auth/register')
      .send({ email: `r-${randomUUID().slice(0, 8)}@example.com`, password: 'password-123' })
      .expect(201);
    return res.body.user.id as string;
  };

  it('is "not asked" for a new learner', async () => {
    expect(await setting(await register())).toBeNull();
  });

  it('can be turned on and off, for this learner only', async () => {
    const [a, b] = [await register(), await register()];
    for (const memoryEnabled of [true, false]) {
      await patch(a, { memoryEnabled }).expect(200);
      expect(await setting(a)).toBe(memoryEnabled);
    }
    expect(await setting(b)).toBeNull();
  });

  it('cannot be set back to "not asked"', async () => {
    const id = await register();
    await patch(id, { memoryEnabled: true }).expect(200);
    const res = await patch(id, { memoryEnabled: null }).expect(400);
    expect(ErrorResponse.parse(res.body).code).toBe('VALIDATION_FAILED');
    expect(await setting(id)).toBe(true);
  });
});
