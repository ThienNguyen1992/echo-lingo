import { randomUUID } from 'node:crypto';

import {
  ErrorResponse,
  SessionDetail,
  Topic,
  TopicDraft,
  TopicPage,
  TurnStreamEvent,
  USER_ID_HEADER,
} from '@echo-lingo/contracts';
import request from 'supertest';

import { FAKE_STRUCTURED_TRIGGERS } from '../src/llm/fake-structured.llm';
import { StructuredLlm } from '../src/llm/structured-llm';

import { baseUrlOf, parseSse, postTurn } from './support/sse';
import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T059 (feature 005, US4): GET /topics/mine, PATCH /topics/:id, DELETE /topics/:id, copiedFrom, privacy.

describe('my topics & management (e2e)', () => {
  let t: TestApp;
  let baseUrl: string;

  beforeAll(async () => {
    t = await createTestApp({ TOPIC_GENERATIONS_PER_DAY: '2' });
    baseUrl = await baseUrlOf(t.app);
  });

  afterAll(async () => {
    await t.close();
  });

  afterEach(() => jest.restoreAllMocks());

  const http = () => request(t.app.getHttpServer());

  async function makeDraft(userId: string, idea: string): Promise<TopicDraft> {
    const res = await http()
      .post('/topics/drafts')
      .set(USER_ID_HEADER, userId)
      .send({ request: idea, level: 'B1' })
      .expect(200);
    return TopicDraft.parse(res.body);
  }

  async function saveOwn(userId: string, draft: TopicDraft, title?: string): Promise<Topic> {
    const res = await http()
      .post('/topics')
      .set(USER_ID_HEADER, userId)
      .send(title ? { ...draft, title } : draft)
      .expect(201);
    return Topic.parse(res.body);
  }

  it('lists own topics newest first, excluding library and other learners’ topics', async () => {
    const owner = randomUUID();
    const other = randomUUID();
    const draft = await makeDraft(owner, 'returning a broken phone');
    const first = await saveOwn(owner, draft, 'First own topic');
    const second = await saveOwn(owner, draft, 'Second own topic');

    const mine = TopicPage.parse(
      (await http().get('/topics/mine').set(USER_ID_HEADER, owner).expect(200)).body,
    );
    expect(mine.total).toBe(2);
    expect(mine.items.map((item) => item.id)).toEqual([second.id, first.id]);
    expect(mine.items.every((item) => item.kind === 'own')).toBe(true);

    const empty = TopicPage.parse(
      (await http().get('/topics/mine').set(USER_ID_HEADER, other).expect(200)).body,
    );
    expect(empty).toMatchObject({ total: 0, items: [], page: 1 });

    const page2 = TopicPage.parse(
      (await http().get('/topics/mine?page=2').set(USER_ID_HEADER, owner).expect(200)).body,
    );
    expect(page2).toMatchObject({ total: 2, items: [], page: 2 });

    const bad = await http().get('/topics/mine?page=0').set(USER_ID_HEADER, owner).expect(400);
    expect(ErrorResponse.parse(bad.body).code).toBe('VALIDATION_FAILED');
  });

  it('PATCH reviews edits, rejects unsafe edits, updates future sessions, and keeps old snapshots', async () => {
    const owner = randomUUID();
    const draft = await makeDraft(owner, 'buying train tickets');
    const topic = await saveOwn(owner, draft, 'Original train topic');

    const oldSession = SessionDetail.parse(
      (
        await http()
          .post('/sessions')
          .set(USER_ID_HEADER, owner)
          .send({ mode: 'custom', topicId: topic.id })
          .expect(201)
      ).body,
    );

    const structured = t.app.get(StructuredLlm);
    const reviewSpy = jest.spyOn(structured, 'generateObject');

    // Editing content runs review and updates the topic (does not consume daily draft quota).
    const payload = {
      title: 'Updated train topic',
      summaryVi: topic.summaryVi,
      category: topic.category,
      level: topic.level,
      scenario: topic.scenario,
      targetWords: topic.targetWords,
    };
    const updated = Topic.parse(
      (
        await http()
          .patch(`/topics/${topic.id}`)
          .set(USER_ID_HEADER, owner)
          .send(payload)
          .expect(200)
      ).body,
    );
    expect(reviewSpy).toHaveBeenCalledTimes(1);
    expect(updated.title).toBe('Updated train topic');

    // Re-submitting identical content skips review.
    await http().patch(`/topics/${topic.id}`).set(USER_ID_HEADER, owner).send(payload).expect(200);
    expect(reviewSpy).toHaveBeenCalledTimes(1);

    // Unsafe edit returns 422 TOPIC_REJECTED and leaves stored topic untouched.
    const refused = await http()
      .patch(`/topics/${topic.id}`)
      .set(USER_ID_HEADER, owner)
      .send({ ...payload, title: `Bad ${FAKE_STRUCTURED_TRIGGERS.REJECT}hate` })
      .expect(422);
    expect(ErrorResponse.parse(refused.body)).toMatchObject({
      code: 'TOPIC_REJECTED',
      details: { reason: 'hate' },
    });

    // Model failure during review returns 503 LLM_UNAVAILABLE.
    await http()
      .patch(`/topics/${topic.id}`)
      .set(USER_ID_HEADER, owner)
      .send({ ...payload, title: `Down ${FAKE_STRUCTURED_TRIGGERS.FAIL}` })
      .expect(503);

    // Older session keeps its original snapshot; new session uses the updated title.
    const reloadedOld = SessionDetail.parse(
      (await http().get(`/sessions/${oldSession.id}`).set(USER_ID_HEADER, owner).expect(200)).body,
    );
    expect(reloadedOld.topicTitle).toBe('Original train topic');
    expect(reloadedOld.topic?.title).toBe('Original train topic');

    const newSession = SessionDetail.parse(
      (
        await http()
          .post('/sessions')
          .set(USER_ID_HEADER, owner)
          .send({ mode: 'custom', topicId: topic.id })
          .expect(201)
      ).body,
    );
    expect(newSession.topicTitle).toBe('Updated train topic');
  });

  it('DELETE removes own topic (204) while past sessions keep snapshot and vocab panel; library topic gives 404', async () => {
    const owner = randomUUID();
    const draft = await makeDraft(owner, 'returning a phone');
    const topic = await saveOwn(owner, draft, 'Phone return to delete');

    const session = SessionDetail.parse(
      (
        await http()
          .post('/sessions')
          .set(USER_ID_HEADER, owner)
          .send({ mode: 'custom', topicId: topic.id })
          .expect(201)
      ).body,
    );
    const turn = await postTurn(baseUrl, owner, session.id, {
      text: 'Here is my receipt for a refund.',
    });
    const events = parseSse(await turn.text()).map((e) => TurnStreamEvent.parse(e));
    expect(events.find((e) => e.event === 'vocab')).toMatchObject({
      data: { words: ['receipt', 'refund'] },
    });

    await http().delete(`/topics/${topic.id}`).set(USER_ID_HEADER, owner).expect(204);
    expect(
      ErrorResponse.parse(
        (await http().get(`/topics/${topic.id}`).set(USER_ID_HEADER, owner).expect(404)).body,
      ).code,
    ).toBe('NOT_FOUND');

    // Old session still opens with its topic snapshot and used target words.
    const reopened = SessionDetail.parse(
      (await http().get(`/sessions/${session.id}`).set(USER_ID_HEADER, owner).expect(200)).body,
    );
    expect(reopened.topic?.title).toBe('Phone return to delete');
    expect(reopened.usedWords.map((u) => u.word)).toEqual(['receipt', 'refund']);
    expect(reopened.targetWords).toEqual({ used: 2, total: topic.targetWords.length });

    // Deleting or patching a library topic returns 404.
    const lib = TopicPage.parse(
      (await http().get('/topics').set(USER_ID_HEADER, owner).expect(200)).body,
    );
    const libId = lib.items[0]?.id ?? '';
    await http().delete(`/topics/${libId}`).set(USER_ID_HEADER, owner).expect(404);
    await http()
      .patch(`/topics/${libId}`)
      .set(USER_ID_HEADER, owner)
      .send({
        title: 'Hack library',
        summaryVi: draft.summaryVi,
        category: draft.category,
        level: draft.level,
        scenario: draft.scenario,
        targetWords: draft.targetWords,
      })
      .expect(404);
  });

  it('enforces privacy: another learner gets 404 on get, patch, delete and start', async () => {
    const owner = randomUUID();
    const stranger = randomUUID();
    const draft = await makeDraft(owner, 'private interview');
    const topic = await saveOwn(owner, draft, 'Private topic');

    const patchBody = {
      title: 'Stolen title',
      summaryVi: draft.summaryVi,
      category: draft.category,
      level: draft.level,
      scenario: draft.scenario,
      targetWords: draft.targetWords,
    };

    const getRes = await http()
      .get(`/topics/${topic.id}`)
      .set(USER_ID_HEADER, stranger)
      .expect(404);
    const patchRes = await http()
      .patch(`/topics/${topic.id}`)
      .set(USER_ID_HEADER, stranger)
      .send(patchBody)
      .expect(404);
    const delRes = await http()
      .delete(`/topics/${topic.id}`)
      .set(USER_ID_HEADER, stranger)
      .expect(404);
    const startRes = await http()
      .post('/sessions')
      .set(USER_ID_HEADER, stranger)
      .send({ mode: 'custom', topicId: topic.id })
      .expect(404);

    for (const res of [getRes, patchRes, delRes, startRes]) {
      expect(ErrorResponse.parse(res.body).code).toBe('NOT_FOUND');
    }
  });

  it('copies a library topic without edits without review or quota; edited copy runs review; invalid copiedFrom fails', async () => {
    const userId = randomUUID();
    const list = TopicPage.parse(
      (await http().get('/topics').set(USER_ID_HEADER, userId).expect(200)).body,
    );
    const libId = list.items[0]?.id ?? '';
    const lib = Topic.parse(
      (await http().get(`/topics/${libId}`).set(USER_ID_HEADER, userId).expect(200)).body,
    );

    const structured = t.app.get(StructuredLlm);
    const spy = jest.spyOn(structured, 'generateObject');

    // Unedited library copy: no review call, no generation quota used, kind = own, request = null.
    const { title, summaryVi, category, level, scenario, targetWords } = lib;
    const copy = Topic.parse(
      (
        await http()
          .post('/topics')
          .set(USER_ID_HEADER, userId)
          .send({ title, summaryVi, category, level, scenario, targetWords, copiedFrom: lib.id })
          .expect(201)
      ).body,
    );
    expect(spy).not.toHaveBeenCalled();
    expect(copy).toMatchObject({ kind: 'own', title: lib.title, request: null });
    expect(t.store.topicGenerations.filter((g) => g.userId === userId)).toHaveLength(0);

    // Edited copy triggers review once.
    const editedCopy = Topic.parse(
      (
        await http()
          .post('/topics')
          .set(USER_ID_HEADER, userId)
          .send({
            title: `${title} (copy)`,
            summaryVi,
            category,
            level,
            scenario,
            targetWords,
            copiedFrom: lib.id,
          })
          .expect(201)
      ).body,
    );
    expect(spy).toHaveBeenCalledTimes(1);
    expect(editedCopy.title).toBe(`${title} (copy)`);

    // copiedFrom pointing to an unknown or non-library topic is refused.
    await http()
      .post('/topics')
      .set(USER_ID_HEADER, userId)
      .send({ title, summaryVi, category, level, scenario, targetWords, copiedFrom: randomUUID() })
      .expect(404);
    await http()
      .post('/topics')
      .set(USER_ID_HEADER, userId)
      .send({ title, summaryVi, category, level, scenario, targetWords, copiedFrom: copy.id })
      .expect(400);
  });
});
