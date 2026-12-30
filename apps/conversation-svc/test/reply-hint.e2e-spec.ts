import { randomUUID } from 'node:crypto';

import { ReplyHint, SessionDetail, USER_ID_HEADER } from '@echo-lingo/contracts';
import request from 'supertest';

import { FAKE_REPLY_HINT } from '../src/llm/fake-structured.llm';
import { StructuredLlm } from '../src/llm/structured-llm';
import { MessageRepository } from '../src/persistence/message.repository';
import type { MessageRecord } from '../src/persistence/records';
import { isPoorExample } from '../src/sessions/reply-hint.service';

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

  it.each([
    ['forward to playing with my friends.', 'What do you look forward to?', true],
    ['I would make her breakfast and help her.', 'I would make her breakfast. And you?', true],
    ['I like working with people.', 'Do you like working with people?', false],
    ['I would go to the park with my dog.', 'What would you do if it rained?', false],
  ])('sees that an example is a piece or a copy: %s', (example, partner, poor) => {
    expect(isPoorExample(example, partner)).toBe(poor);
  });

  it('asks once more after a poor example, and keeps the first one when that is no better', async () => {
    const id = await startSession();
    const poor = { last: 'fun', ...FAKE_REPLY_HINT, example: 'forward to playing.' };
    const model = jest.spyOn(t.app.get(StructuredLlm), 'generateObject');
    model.mockClear();
    model.mockResolvedValueOnce(poor);
    expect((await hint(id).expect(200)).body).toEqual(FAKE_REPLY_HINT);
    expect(model.mock.calls[1]?.[0].input).toContain('Not good enough: "forward to playing."');
    model.mockResolvedValueOnce(poor).mockRejectedValueOnce(new Error('too late'));
    expect((await hint(id).expect(200)).body.example).toBe(poor.example);
  });

  it('repeats the question of the partner at the end, and nothing when there is none', async () => {
    const id = await startSession();
    const model = jest.spyOn(t.app.get(StructuredLlm), 'generateObject');
    const recent = jest.spyOn(t.app.get(MessageRepository), 'recent');
    const asked = async (content: string) => {
      model.mockClear();
      recent.mockResolvedValueOnce([{ author: 'partner', content } as MessageRecord]);
      await hint(id).expect(200);
      return model.mock.calls[0]?.[0].input;
    };
    expect(await asked('I like tea. What do you drink? Tell me!')).toMatch(
      /\nThe learner now answers this: "What do you drink\?"$/,
    );
    expect(await asked('I like tea.')).not.toContain('now answers this');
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
