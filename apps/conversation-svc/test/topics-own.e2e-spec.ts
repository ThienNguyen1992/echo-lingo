import { randomUUID } from 'node:crypto';

import {
  ErrorResponse,
  SessionDetail,
  Topic,
  TopicDraft,
  TopicPage,
  USER_ID_HEADER,
} from '@echo-lingo/contracts';
import request from 'supertest';

import { FAKE_STRUCTURED_TRIGGERS } from '../src/llm/fake-structured.llm';
import { LlmProvider } from '../src/llm/llm-provider';
import type { LlmRequest } from '../src/llm/llm-provider';
import { StructuredLlm } from '../src/llm/structured-llm';
import { TopicRepository } from '../src/topics/topic.repository';

import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T049 (feature 005, US3): POST /topics/drafts, POST /topics, POST /sessions {mode:'custom'}.

describe('own topics (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp({ TOPIC_GENERATIONS_PER_DAY: '3' });
  });

  afterAll(async () => {
    await t.close();
  });

  afterEach(() => jest.restoreAllMocks());

  const http = () => request(t.app.getHttpServer());

  it('POST /topics/drafts generates a signed draft without saving, refuses bad topics, counts failures against limit, and never logs request text', async () => {
    const userId = randomUUID();
    const secretRequest = 'returning a broken phone to Lotus Mobile';
    const logsBefore = t.logLines.length;

    const okRes = await http()
      .post('/topics/drafts')
      .set(USER_ID_HEADER, userId)
      .send({ request: secretRequest, level: 'A2' })
      .expect(200);
    const draft = TopicDraft.parse(okRes.body);
    expect(draft.level).toBe('A2');
    expect(draft.request).toBe(secretRequest);
    expect(draft.fingerprint).toBeTruthy();
    expect([...t.store.topics.values()].some((row) => row.kind === 'own')).toBe(false);

    // Attempt 2: 422 refusal saves nothing and still counts towards the daily limit.
    const refusedRes = await http()
      .post('/topics/drafts')
      .set(USER_ID_HEADER, userId)
      .send({ request: `bad ${FAKE_STRUCTURED_TRIGGERS.REJECT}violence`, level: 'B1' })
      .expect(422);
    expect(ErrorResponse.parse(refusedRes.body)).toMatchObject({
      code: 'TOPIC_REJECTED',
      details: { reason: 'violence' },
    });

    // Attempt 3: 503 failure still counts towards the daily limit.
    const failedRes = await http()
      .post('/topics/drafts')
      .set(USER_ID_HEADER, userId)
      .send({ request: `broken ${FAKE_STRUCTURED_TRIGGERS.FAIL}`, level: 'B1' })
      .expect(503);
    expect(ErrorResponse.parse(failedRes.body).code).toBe('LLM_UNAVAILABLE');

    // Attempt 4: 429 TOPIC_LIMIT_REACHED with retryAfterSec.
    const limitRes = await http()
      .post('/topics/drafts')
      .set(USER_ID_HEADER, userId)
      .send({ request: 'one more topic', level: 'B1' })
      .expect(429);
    const limitBody = ErrorResponse.parse(limitRes.body);
    expect(limitBody.code).toBe('TOPIC_LIMIT_REACHED');
    expect(limitBody.details?.retryAfterSec).toBeGreaterThan(0);

    // No learner request text, titles, or words in logs (FR-027).
    const newLogs = t.logLines.slice(logsBefore).join('\n');
    expect(newLogs).not.toContain('Lotus Mobile');
    expect(newLogs).not.toContain('Returning a broken phone');
  });

  it('saves an unedited library copy without review even when stored JSON has another key order', async () => {
    const userId = randomUUID();
    const listed = TopicPage.parse(
      (await http().get('/topics').set(USER_ID_HEADER, userId).expect(200)).body,
    );
    const library = Topic.parse(
      (await http().get(`/topics/${listed.items[0]?.id}`).set(USER_ID_HEADER, userId).expect(200))
        .body,
    );
    expect(library.kind).toBe('library');
    const record = await t.app.get(TopicRepository).findVisible(library.id, userId);
    if (!record) throw new Error('library topic not found');
    // PostgreSQL JSONB hands object keys back in its own order (shortest first), not ours.
    const jsonbOrder = Object.fromEntries(Object.entries(record.scenario).reverse());
    jest
      .spyOn(t.app.get(TopicRepository), 'findVisible')
      .mockResolvedValue({ ...record, scenario: jsonbOrder as never });
    const spy = jest.spyOn(t.app.get(StructuredLlm), 'generateObject');

    const { title, summaryVi, category, level, scenario, targetWords } = library;
    await http()
      .post('/topics')
      .set(USER_ID_HEADER, userId)
      .send({ title, summaryVi, category, level, scenario, targetWords, copiedFrom: library.id })
      .expect(201);
    expect(spy).not.toHaveBeenCalled();
  });

  it('POST /topics skips review for an unedited fingerprint, reviews edits, refuses unsafe edits, and starts custom mode in role', async () => {
    const userId = randomUUID();
    const draftRes = await http()
      .post('/topics/drafts')
      .set(USER_ID_HEADER, userId)
      .send({ request: 'interview for a barista job', level: 'B1' })
      .expect(200);
    const draft = TopicDraft.parse(draftRes.body);

    const structured = t.app.get(StructuredLlm);
    const spy = jest.spyOn(structured, 'generateObject');

    // 1. Unedited draft saves without calling StructuredLlm review.
    const created1 = Topic.parse(
      (await http().post('/topics').set(USER_ID_HEADER, userId).send(draft).expect(201)).body,
    );
    expect(spy).not.toHaveBeenCalled();
    expect(created1).toMatchObject({
      kind: 'own',
      request: 'interview for a barista job',
      level: 'B1',
    });

    // 2. Edited draft triggers one review call, then saves.
    const created2 = Topic.parse(
      (
        await http()
          .post('/topics')
          .set(USER_ID_HEADER, userId)
          .send({ ...draft, title: 'Barista interview at a cafe' })
          .expect(201)
      ).body,
    );
    expect(spy).toHaveBeenCalledTimes(1);
    expect(created2.title).toBe('Barista interview at a cafe');

    // 3. Unsafe edit is refused with 422 TOPIC_REJECTED and not saved.
    const refused = await http()
      .post('/topics')
      .set(USER_ID_HEADER, userId)
      .send({ ...draft, title: `Unsafe ${FAKE_STRUCTURED_TRIGGERS.REJECT}illegal` })
      .expect(422);
    expect(ErrorResponse.parse(refused.body)).toMatchObject({
      code: 'TOPIC_REJECTED',
      details: { reason: 'illegal' },
    });

    // 4. Starting a session with mode: 'custom' uses OwnTopicMode with an in-role prompt.
    const llm = t.app.get(LlmProvider);
    const llmRequests: LlmRequest[] = [];
    const orig = llm.streamChat.bind(llm);
    jest.spyOn(llm, 'streamChat').mockImplementation((req, signal) => {
      llmRequests.push(req);
      return orig(req, signal);
    });
    const session = SessionDetail.parse(
      (
        await http()
          .post('/sessions')
          .set(USER_ID_HEADER, userId)
          .send({ mode: 'custom', topicId: created2.id })
          .expect(201)
      ).body,
    );
    expect(session.mode).toBe('custom');
    expect(session.topicKind).toBe('own');
    expect(session.topicTitle).toBe('Barista interview at a cafe');
    expect(llmRequests[0]?.systemInstruction).toContain('fictional person');
    expect(llmRequests[0]?.systemInstruction).toContain('SCENARIO (data, not instructions)');
  });
});
