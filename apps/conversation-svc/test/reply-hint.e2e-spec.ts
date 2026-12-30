import { randomUUID } from 'node:crypto';

import { ReplyHint, SessionDetail, USER_ID_HEADER } from '@echo-lingo/contracts';
import request from 'supertest';

import { FAKE_REPLY_HINT } from '../src/llm/fake-structured.llm';
import { StructuredLlm } from '../src/llm/structured-llm';

import { baseUrlOf, postTurn } from './support/sse';
import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// `POST /sessions/:id/hint`: help for a learner who is stuck.

describe('reply hint', () => {
  let t: TestApp;
  let baseUrl: string;
  const userId = randomUUID();

  beforeAll(async () => {
    t = await createTestApp();
    baseUrl = await baseUrlOf(t.app);
  });

  afterAll(async () => {
    await t.close();
  });

  async function startSession(): Promise<string> {
    const res = await request(t.app.getHttpServer())
      .post('/sessions')
      .set({ [USER_ID_HEADER]: userId })
      .send({ mode: 'free' })
      .expect(201);
    return SessionDetail.parse(res.body).id;
  }

  async function say(sessionId: string, text: string): Promise<void> {
    const res = await postTurn(baseUrl, userId, sessionId, { text, voice: false });
    await res.text();
  }

  const hint = (sessionId: string, owner = userId) =>
    request(t.app.getHttpServer())
      .post(`/sessions/${sessionId}/hint`)
      .set({ [USER_ID_HEADER]: owner });

  it('gives words, a sentence starter and an example answer', async () => {
    const res = await hint(await startSession()).expect(200);
    expect(ReplyHint.parse(res.body)).toEqual(FAKE_REPLY_HINT);
  });

  it('asks for three words, and ends the sentence starter with dots', async () => {
    const id = await startSession();
    const model = jest.spyOn(t.app.get(StructuredLlm), 'generateObject');
    for (const phrase of ['On weekends I', 'On weekends I ...', 'On weekends I…']) {
      model.mockResolvedValueOnce({ last: 'the weekend', ...FAKE_REPLY_HINT, phrase });
      const res = await hint(id).expect(200);
      expect(res.body).toEqual({ ...FAKE_REPLY_HINT, phrase: 'On weekends I…' });
    }
    expect(model.mock.calls[0]?.[0].jsonSchema).toMatchObject({
      required: expect.arrayContaining(['last']),
      properties: { words: { minItems: 3 } },
    });
  });

  it('is only for the owner, and only while the conversation is open', async () => {
    const id = await startSession();
    await hint(id, randomUUID()).expect(404);
    await request(t.app.getHttpServer())
      .post(`/sessions/${id}/end`)
      .set({ [USER_ID_HEADER]: userId })
      .expect(200);
    const res = await hint(id).expect(409);
    expect(res.body.code).toBe('SESSION_ENDED');
  });

  it.each(['trigger:generation_fail', 'trigger:invalid_shape'])(
    'answers 503 when the model fails (%s)',
    async (trigger) => {
      const id = await startSession();
      await say(id, `I like music ${trigger}`);
      const res = await hint(id).expect(503);
      expect(res.body.code).toBe('LLM_UNAVAILABLE');
    },
  );
});
