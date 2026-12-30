import { randomUUID } from 'node:crypto';

import { AiActivity, USER_ID_HEADER } from '@echo-lingo/contracts';
import request from 'supertest';

import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

describe('GET /ai/activity', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.close());

  it('answers a signed-in learner only', async () => {
    const server = t.app.getHttpServer();
    await request(server).get('/ai/activity').expect(401);
    const answer = await request(server)
      .get('/ai/activity')
      .set(USER_ID_HEADER, randomUUID())
      .expect(200);
    expect(AiActivity.parse(answer.body).calls).toEqual([]);
  });
});
