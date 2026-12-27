import 'reflect-metadata';

import { randomUUID } from 'node:crypto';

import { AccessTokenClaims, ErrorResponse, Me } from '@echo-lingo/contracts';
import request from 'supertest';

import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T041 (User Story 3): a new learner chooses a level and goals before anything else.

/** The claims of a JWT, without checking it (token.service.spec covers the signature). */
function claimsOf(token: string): AccessTokenClaims {
  const payload = token.split('.')[1] ?? '';
  return AccessTokenClaims.parse(JSON.parse(Buffer.from(payload, 'base64url').toString()));
}

describe('onboarding: PATCH /users/me', () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp();
  });

  afterAll(() => testApp.close());

  const http = () => request(testApp.app.getHttpServer());
  const patch = (userId: string, body: object) =>
    http().patch('/users/me').set('x-user-id', userId).send(body);

  async function signUp(): Promise<{ id: string; accessToken: string }> {
    const res = await http()
      .post('/auth/register')
      .send({ email: `o-${randomUUID().slice(0, 8)}@example.com`, password: 'password-123' })
      .expect(201);
    return { id: res.body.user.id as string, accessToken: res.body.accessToken as string };
  }

  it('a new account starts with onboardingCompleted=false and onb=false in its token', async () => {
    const { id, accessToken } = await signUp();
    const me = Me.parse((await http().get('/users/me').set('x-user-id', id).expect(200)).body);
    expect(me.profile).toMatchObject({ onboardingCompleted: false, cefrLevel: null, goals: [] });
    expect(claimsOf(accessToken).onb).toBe(false);
  });

  it('level only keeps it false and issues no new token', async () => {
    const { id } = await signUp();
    const res = await patch(id, { cefrLevel: 'A2' }).expect(200);
    expect(Me.parse(res.body).profile).toMatchObject({
      cefrLevel: 'A2',
      onboardingCompleted: false,
    });
    expect(res.headers['x-access-token']).toBeUndefined();
  });

  it('level + goals completes onboarding and returns a new token with onb=true', async () => {
    const { id } = await signUp();
    const res = await patch(id, { cefrLevel: 'B1', goals: ['travel'] }).expect(200);
    const me = Me.parse(res.body);
    expect(me.profile).toMatchObject({
      cefrLevel: 'B1',
      goals: ['travel'],
      onboardingCompleted: true,
    });
    expect(res.headers['cache-control']).toBe('no-store');
    const claims = claimsOf(res.headers['x-access-token'] as string);
    expect(claims).toMatchObject({ sub: id, onb: true });

    // Later edits keep it complete and need no new token.
    const later = await patch(id, { goals: ['travel', 'ielts_speaking'] }).expect(200);
    expect(Me.parse(later.body).profile.onboardingCompleted).toBe(true);
    expect(later.headers['x-access-token']).toBeUndefined();
  });

  it('goals in two steps: level first, then goals completes it', async () => {
    const { id } = await signUp();
    await patch(id, { cefrLevel: 'C1' }).expect(200);
    const res = await patch(id, { goals: ['job_interview'] }).expect(200);
    expect(Me.parse(res.body).profile.onboardingCompleted).toBe(true);
    expect(claimsOf(res.headers['x-access-token'] as string).onb).toBe(true);
  });

  it.each([
    ['A1', 'slow'],
    ['A2', 'slow'],
    ['B1', 'normal'],
  ])('a first level of %s starts with %s speech', async (cefrLevel, speechRate) => {
    const { id } = await signUp();
    const res = await patch(id, { cefrLevel, goals: ['travel'] }).expect(200);
    expect(Me.parse(res.body).profile.speechRate).toBe(speechRate);
  });

  it("a learner's own speed wins, at the first level and after a later change of level", async () => {
    const { id } = await signUp();
    const first = await patch(id, { cefrLevel: 'A1', speechRate: 'normal' }).expect(200);
    expect(Me.parse(first.body).profile.speechRate).toBe('normal');
    const later = await patch(id, { cefrLevel: 'A2' }).expect(200);
    expect(Me.parse(later.body).profile.speechRate).toBe('normal');
  });

  it('400 VALIDATION_FAILED for no goals, duplicate goals, an unknown level or read-only fields', async () => {
    const { id } = await signUp();
    for (const body of [
      { goals: [] },
      { goals: ['travel', 'travel'] },
      { cefrLevel: 'D1' },
      { onboardingCompleted: true },
      { nativeLanguage: 'en' },
    ]) {
      const res = await patch(id, body).expect(400);
      expect(ErrorResponse.parse(res.body).code).toBe('VALIDATION_FAILED');
    }
    const me = Me.parse((await http().get('/users/me').set('x-user-id', id).expect(200)).body);
    expect(me.profile.onboardingCompleted).toBe(false);
  });

  it('401 without the gateway-set learner id', async () => {
    const res = await http().patch('/users/me').send({ cefrLevel: 'B1' }).expect(401);
    expect(ErrorResponse.parse(res.body).code).toBe('UNAUTHENTICATED');
  });
});
