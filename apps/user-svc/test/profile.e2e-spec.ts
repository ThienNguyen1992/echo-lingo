import 'reflect-metadata';

import { randomUUID } from 'node:crypto';

import { ErrorResponse, Me } from '@echo-lingo/contracts';
import request from 'supertest';

import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T047 (User Story 4): every preference can be edited; invalid input changes nothing (FR-019).

describe('profile: PATCH /users/me', () => {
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

  /** A learner who finished onboarding (B1, travel). */
  async function learner(): Promise<string> {
    const res = await http()
      .post('/auth/register')
      .send({ email: `p-${randomUUID().slice(0, 8)}@example.com`, password: 'password-123' })
      .expect(201);
    const id = res.body.user.id as string;
    await patch(id, { cefrLevel: 'B1', goals: ['travel'] }).expect(200);
    return id;
  }

  it.each([
    ['displayName', 'Nguyễn Thị Ánh 🌸'],
    ['cefrLevel', 'C1'],
    ['goals', ['ielts_speaking', 'study_abroad', 'travel']],
    ['preferredVoice', 'af_heart'],
    ['preferredVoice', 'am_michael'],
    ['preferredVoice', 'bf_emma'],
    ['preferredVoice', 'bm_george'],
    ['speechRate', 'slow'],
    ['saveRecordings', false],
  ])('%s can be changed and is kept', async (field, value) => {
    const id = await learner();
    const res = await patch(id, { [field]: value }).expect(200);
    expect(Me.parse(res.body).profile).toMatchObject({ [field]: value });
    expect((await getMe(id)).profile).toMatchObject({ [field]: value, onboardingCompleted: true });
  });

  it('saveRecordings defaults to on, and off persists (FR-013)', async () => {
    const id = await learner();
    expect((await getMe(id)).profile.saveRecordings).toBe(true);
    await patch(id, { saveRecordings: false }).expect(200);
    expect((await getMe(id)).profile.saveRecordings).toBe(false);
  });

  it('several fields at once, with the name trimmed', async () => {
    const id = await learner();
    const res = await patch(id, {
      displayName: '  Lan  ',
      preferredVoice: 'am_michael',
      speechRate: 'slow',
    }).expect(200);
    expect(Me.parse(res.body).profile).toMatchObject({
      displayName: 'Lan',
      preferredVoice: 'am_michael',
      speechRate: 'slow',
    });
  });

  it.each([
    ['empty name', { displayName: '   ' }, 'displayName'],
    ['51-character name', { displayName: 'a'.repeat(51) }, 'displayName'],
    ['no goals', { goals: [] }, 'goals'],
    ['unknown goal', { goals: ['cooking'] }, 'goals.0'],
    ['unknown level', { cefrLevel: 'D1' }, 'cefrLevel'],
    ['unknown voice', { preferredVoice: 'robot' }, 'preferredVoice'],
    ['unknown speed', { speechRate: 'fast' }, 'speechRate'],
    ['non-boolean recordings', { saveRecordings: 'no' }, 'saveRecordings'],
    ['native language', { nativeLanguage: 'en' }, ''],
  ])('%s → 400 with a field error, profile unchanged', async (_case, body, path) => {
    const id = await learner();
    const before = await getMe(id);
    // A valid field in the same request is not saved either.
    const res = await patch(id, {
      ...body,
      speechRate: (body as { speechRate?: string }).speechRate ?? 'slow',
    }).expect(400);
    const error = ErrorResponse.parse(res.body);
    expect(error.code).toBe('VALIDATION_FAILED');
    const issues = (error.details as { issues: { path: string }[] }).issues;
    expect(issues.map((issue) => issue.path)).toContain(path);
    expect(await getMe(id)).toEqual(before);
  });
});
