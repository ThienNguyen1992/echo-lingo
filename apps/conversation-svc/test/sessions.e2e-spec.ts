import { randomUUID } from 'node:crypto';

import { ErrorResponse, SessionDetail, USER_ID_HEADER } from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import request from 'supertest';

import { FAKE_OPENER } from '../src/llm/fake-llm.provider';
import { LlmError, LlmProvider } from '../src/llm/llm-provider';
import { PROMPT_VERSION } from '../src/prompts/prompt-bundle';

import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T023 (feature 003, US1): starting a Free-talk session.

describe('POST /sessions and GET /sessions/:id', () => {
  let t: TestApp;
  const userId = randomUUID();

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(async () => {
    await t.close();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const create = (body: unknown, user = userId) =>
    request(t.app.getHttpServer())
      .post('/sessions')
      .set(USER_ID_HEADER, user)
      .send(body as object);

  it('201 with the opener as message 1 and the level from the learner profile', async () => {
    t.learners.currentLevel = 'B2';
    const res = await create({ mode: 'free' }).expect(201);
    const session = SessionDetail.parse(res.body);
    expect(session).toMatchObject({ mode: 'free', status: 'open', cefrLevel: 'B2', turnCount: 0 });
    expect(session.messages).toEqual([
      expect.objectContaining({
        seq: 1,
        author: 'partner',
        content: FAKE_OPENER,
        state: 'complete',
      }),
    ]);
    expect(session.openerError).toBeUndefined();
    expect(t.store.sessions.get(session.id)?.promptVersion).toBe(`free@${PROMPT_VERSION}`);

    const again = await request(t.app.getHttpServer())
      .get(`/sessions/${session.id}`)
      .set(USER_ID_HEADER, userId)
      .expect(200);
    expect(SessionDetail.parse(again.body).messages).toHaveLength(1);
  });

  it('still starts the session when the opener fails, with openerError', async () => {
    jest.spyOn(t.app.get(LlmProvider), 'streamChat').mockImplementationOnce(
      // eslint-disable-next-line require-yield
      async function* () {
        throw new LlmError('rate_limited', 'busy');
      },
    );
    const res = await create({ mode: 'free' }).expect(201);
    const session = SessionDetail.parse(res.body);
    expect(session.messages).toEqual([]);
    expect(session.openerError).toBe('LLM_RATE_LIMITED');
    expect(t.store.sessions.has(session.id)).toBe(true);
  });

  it('400 VALIDATION_FAILED for an unknown or not-yet-available mode', async () => {
    for (const mode of ['karaoke', 'topic']) {
      const res = await create({ mode }).expect(400);
      expect(ErrorResponse.parse(res.body).code).toBe('VALIDATION_FAILED');
    }
  });

  it('503 UPSTREAM_UNAVAILABLE when the learner level cannot be read, and no session', async () => {
    const before = t.store.sessions.size;
    jest
      .spyOn(t.learners, 'profile')
      .mockRejectedValueOnce(new ApiException(503, 'UPSTREAM_UNAVAILABLE', 'down'));
    const res = await create({ mode: 'free' }).expect(503);
    expect(ErrorResponse.parse(res.body).code).toBe('UPSTREAM_UNAVAILABLE');
    expect(t.store.sessions.size).toBe(before);
  });

  it('401 without x-user-id; 404 for a foreign, missing or malformed id (FR-024)', async () => {
    await request(t.app.getHttpServer()).post('/sessions').send({ mode: 'free' }).expect(401);
    const own = SessionDetail.parse((await create({ mode: 'free' }).expect(201)).body);
    const cases: [string, string][] = [
      [randomUUID(), own.id],
      [userId, randomUUID()],
      [userId, 'not-a-uuid'],
    ];
    for (const [user, id] of cases) {
      const res = await request(t.app.getHttpServer())
        .get(`/sessions/${id}`)
        .set(USER_ID_HEADER, user)
        .expect(404);
      expect(ErrorResponse.parse(res.body).code).toBe('NOT_FOUND');
    }
  });
});
