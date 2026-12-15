import 'reflect-metadata';

import { randomUUID } from 'node:crypto';

import { CORRECTION_MODES, ErrorResponse, Me } from '@echo-lingo/contracts';
import request from 'supertest';

import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T007 (feature 012): the correction mode is a profile field, Balanced until chosen (FR-001, FR-003).

describe('profile: correctionMode', () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  afterAll(() => testApp.close());

  const http = () => request(testApp.app.getHttpServer());
  const getMe = async (id: string) =>
    Me.parse((await http().get('/users/me').set('x-user-id', id).expect(200)).body);
  const patch = (id: string, body: object) =>
    http().patch('/users/me').set('x-user-id', id).send(body);
  const register = async (): Promise<string> => {
    const res = await http()
      .post('/auth/register')
      .send({ email: `m-${randomUUID().slice(0, 8)}@example.com`, password: 'password-123' })
      .expect(201);
    return res.body.user.id as string;
  };

  it('is Balanced for a new learner', async () => {
    expect((await getMe(await register())).profile.correctionMode).toBe('balanced');
  });

  it.each(CORRECTION_MODES)('can be changed to %s and is kept', async (mode) => {
    const id = await register();
    const res = await patch(id, { correctionMode: mode }).expect(200);
    expect(Me.parse(res.body).profile.correctionMode).toBe(mode);
    expect((await getMe(id)).profile.correctionMode).toBe(mode);
  });

  it('changing it leaves the other fields alone', async () => {
    const id = await register();
    const before = (await getMe(id)).profile;
    await patch(id, { correctionMode: 'accuracy_first' }).expect(200);
    expect((await getMe(id)).profile).toEqual({ ...before, correctionMode: 'accuracy_first' });
  });

  it('refuses an unknown mode and saves nothing, also from the same request', async () => {
    const id = await register();
    const res = await patch(id, { correctionMode: 'strict', speechRate: 'slow' }).expect(400);
    const error = ErrorResponse.parse(res.body);
    expect(error.code).toBe('VALIDATION_FAILED');
    const issues = (error.details as { issues: { path: string }[] }).issues;
    expect(issues.map((issue) => issue.path)).toContain('correctionMode');
    expect((await getMe(id)).profile).toMatchObject({
      correctionMode: 'balanced',
      speechRate: 'normal',
    });
  });

  it("does not change another learner's mode", async () => {
    const [a, b] = [await register(), await register()];
    await patch(a, { correctionMode: 'fluency_first' }).expect(200);
    expect((await getMe(b)).profile.correctionMode).toBe('balanced');
  });
});
