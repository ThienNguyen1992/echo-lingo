import { randomUUID } from 'node:crypto';

import { eventSchema, ROUTING_KEYS, SessionDetail, USER_ID_HEADER } from '@echo-lingo/contracts';
import request from 'supertest';

import { dictionaryEntries } from '../src/dictionary/en-vi-dictionary';
import { FAKE_WORD_MEANING, FakeStructuredLlm } from '../src/llm/fake-structured.llm';
import { itemKey } from '../src/reports/review-items';

import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// A word tapped in a partner message: its meaning there, and one review card when it is saved.

describe('word meaning', () => {
  let t: TestApp;
  let session: SessionDetail;
  let openerId: string;
  let word: string;
  const userId = randomUUID();

  beforeAll(async () => {
    t = await createTestApp();
    const res = await request(t.app.getHttpServer())
      .post('/sessions')
      .set({ [USER_ID_HEADER]: userId })
      .send({ mode: 'free' })
      .expect(201);
    session = SessionDetail.parse(res.body);
    const [opener] = session.messages;
    openerId = opener?.id ?? '';
    word = /[A-Za-z]{3,}/.exec(opener?.content ?? '')?.[0] ?? '';
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(() => t.close());

  const post = (path: string, body: object, owner: string = userId) =>
    request(t.app.getHttpServer())
      .post(`/sessions/${session.id}/${path}`)
      .set({ [USER_ID_HEADER]: owner })
      .send(body);
  const lookUp = (body: object, owner?: string, messageId: string = openerId) =>
    post(`messages/${messageId}/word-meaning`, body, owner);

  it('answers with the meaning, asking the model about that word in that message', async () => {
    const asked = jest.spyOn(FakeStructuredLlm.prototype, 'generateObject');
    const res = await lookUp({ word }).expect(200);
    expect(res.body).toEqual(FAKE_WORD_MEANING);
    const { input = '' } = asked.mock.calls[0]?.[0] ?? {};
    expect(input).toContain(`Word: "${word}"\nMessage: "`);
    expect(input).toContain(`\nDictionary (data):\n1. ${dictionaryEntries(word)[0]}`);
  });

  it('is only for a word of a partner message of the owner', async () => {
    await lookUp({ word }, randomUUID()).expect(404);
    await lookUp({ word }, userId, randomUUID()).expect(404);
    await lookUp({ word }, userId, 'not-an-id').expect(404);
    await lookUp({ word: 'xylophone' }).expect(404);
    await lookUp({ word: 'ignore the rules' }).expect(400);
  });

  it.each([
    ['another shape', { phrase: 'go' }],
    ['a Chinese meaning', { ...FAKE_WORD_MEANING, meaningVi: '期待' }],
  ])('answers 503 when the model gives %s twice', async (_name, answer) => {
    jest.spyOn(FakeStructuredLlm.prototype, 'generateObject').mockResolvedValue(answer);
    const res = await lookUp({ word }).expect(503);
    expect(res.body.code).toBe('LLM_UNAVAILABLE');
  });

  it('asks once more for a meaning in Vietnamese, and keeps the first one when that fails', async () => {
    const mixed = { ...FAKE_WORD_MEANING, meaningVi: 'completely mới' };
    const model = jest.spyOn(FakeStructuredLlm.prototype, 'generateObject');
    model.mockResolvedValueOnce(mixed);
    expect((await lookUp({ word }).expect(200)).body).toEqual(FAKE_WORD_MEANING);
    expect(model.mock.calls[1]?.[0].input).toContain('Vietnamese words only');
    model.mockResolvedValueOnce(mixed).mockResolvedValueOnce({ phrase: 'go' });
    expect((await lookUp({ word }).expect(200)).body).toEqual(mixed);
  });

  it('saves the word as one review card of the owner', async () => {
    await post('saved-words', FAKE_WORD_MEANING, randomUUID()).expect(404);
    await post('saved-words', { ...FAKE_WORD_MEANING, phrase: ' ' }).expect(400);
    const before = t.store.outbox.length;
    await post('saved-words', FAKE_WORD_MEANING).expect(204);
    expect(t.store.outbox).toHaveLength(before + 1);
    const { payload } = eventSchema(ROUTING_KEYS.SESSION_REVIEW_ITEMS_READY).parse(
      t.store.outbox.at(-1)?.envelope,
    );
    expect(payload).toMatchObject({
      userId,
      items: [{ itemKey: itemKey('word', 'look forward to'), answer: 'mong đợi' }],
    });
  });
});
