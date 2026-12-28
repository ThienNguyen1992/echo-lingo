import { randomUUID } from 'node:crypto';

import {
  ErrorResponse,
  SessionDetail,
  SessionPage,
  SkipWarmupResult,
  USER_ID_HEADER,
} from '@echo-lingo/contracts';
import request from 'supertest';

import { LlmProvider } from '../src/llm/llm-provider';
import type { LlmRequest } from '../src/llm/llm-provider';

import { baseUrlOf, postTurn } from './support/sse';
import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T011 (feature 009): sessions are created with a plan; old sessions have none; skip warm-up.

describe('guided sessions (e2e)', () => {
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

  afterEach(() => jest.restoreAllMocks());

  const http = () => request(t.app.getHttpServer());

  const create = (body: Record<string, unknown>, user = userId) =>
    http().post('/sessions').set(USER_ID_HEADER, user).send(body);

  const skip = (id: string, user = userId) =>
    http().post(`/sessions/${id}/mc/skip-warmup`).set(USER_ID_HEADER, user);

  function topicId(slug: string): string {
    const topic = [...t.store.topics.values()].find((row) => row.slug === slug);
    if (!topic) throw new Error(`missing preset ${slug}`);
    return topic.id;
  }

  async function started(body: Record<string, unknown>): Promise<SessionDetail> {
    const res = await create(body).expect(201);
    return SessionDetail.parse(res.body);
  }

  describe('creating', () => {
    it.each([5, 10, 15, 20])('plans a %i-minute session from the greeting', async (lengthMin) => {
      const session = await started({ mode: 'free', lengthMin });
      expect(session.plan).toMatchObject({
        lengthMin,
        role: 'partner',
        stage: 'greeting',
        stageIndex: 0,
        stageTurns: 0,
        warmupSkipped: false,
        hostTurnDue: null,
        practice: null,
      });
      const start = Date.parse(session.startedAt);
      expect(Date.parse(session.plan?.endsAt ?? '') - start).toBe(lengthMin * 60_000);
      expect(session.lengthMin).toBe(lengthMin);
      expect(session.role).toBe('partner');
    });

    it('uses 10 minutes when the request has no length', async () => {
      const session = await started({ mode: 'free' });
      expect(session.plan?.lengthMin).toBe(10);
    });

    it.each([7, 0, 25, '5', null])('refuses the length %p', async (lengthMin) => {
      const res = await create({ mode: 'free', lengthMin }).expect(400);
      expect(ErrorResponse.parse(res.body).code).toBe('VALIDATION_FAILED');
    });

    it('gives the role by mode: tutor for a library topic, interviewer for an interview', async () => {
      const hotel = await started({ mode: 'topic', topicId: topicId('checking-in-at-a-hotel') });
      expect(hotel.role).toBe('tutor');
      const interview = await started({ mode: 'topic', topicId: topicId('job-interview') });
      expect(interview.role).toBe('interviewer');
    });

    it('starts an Image talk with the warm-up already skipped, as a tutor', async () => {
      const session = await started({ mode: 'image', theme: 'surprise' });
      expect(session.plan).toMatchObject({ role: 'tutor', warmupSkipped: true, stage: 'greeting' });
    });

    it('writes the opener with the role and the greeting text, and nothing about later stages', async () => {
      const requests: LlmRequest[] = [];
      const llm = t.app.get(LlmProvider);
      const stream = llm.streamChat.bind(llm);
      jest.spyOn(llm, 'streamChat').mockImplementation((req, signal) => {
        requests.push(req);
        return stream(req, signal);
      });
      await started({ mode: 'free' });
      const instruction = requests[0]?.systemInstruction ?? '';
      expect(instruction).toContain('Your role in this session: conversation partner');
      expect(instruction).toContain('Stage: greeting');
      expect(instruction).not.toContain('Stage: spoken feedback');
    });

    it('keeps the plan in the one-session read and in the history list', async () => {
      const session = await started({ mode: 'free', lengthMin: 5 });
      const read = await http()
        .get(`/sessions/${session.id}`)
        .set(USER_ID_HEADER, userId)
        .expect(200);
      expect(SessionDetail.parse(read.body).plan).toMatchObject({
        lengthMin: 5,
        stage: 'greeting',
      });
      const list = await http().get('/sessions').set(USER_ID_HEADER, userId).expect(200);
      const row = SessionPage.parse(list.body).items.find((item) => item.id === session.id);
      expect(row).toMatchObject({ lengthMin: 5, role: 'partner' });
    });
  });

  describe('a session from before the plan', () => {
    it('has no plan and no length or role', async () => {
      const session = await started({ mode: 'free' });
      const record = t.store.sessions.get(session.id);
      if (!record) throw new Error('missing session');
      record.plan = null;
      const read = await http()
        .get(`/sessions/${session.id}`)
        .set(USER_ID_HEADER, userId)
        .expect(200);
      const detail = SessionDetail.parse(read.body);
      expect(detail.plan).toBeNull();
      expect(detail.lengthMin).toBeNull();
      expect(detail.role).toBeNull();
    });

    it('refuses to skip a warm-up it does not have', async () => {
      const session = await started({ mode: 'free' });
      const record = t.store.sessions.get(session.id);
      if (!record) throw new Error('missing session');
      record.plan = null;
      const res = await skip(session.id).expect(409);
      expect(ErrorResponse.parse(res.body).code).toBe('MC_NOT_ACTIVE');
    });
  });

  describe('POST /sessions/:id/mc/skip-warmup', () => {
    it('marks the warm-up skipped during the greeting and keeps the greeting', async () => {
      const session = await started({ mode: 'free' });
      const res = await skip(session.id).expect(200);
      expect(SkipWarmupResult.parse(res.body).plan).toMatchObject({
        stage: 'greeting',
        warmupSkipped: true,
      });
    });

    it('is harmless to repeat', async () => {
      const session = await started({ mode: 'free' });
      await skip(session.id).expect(200);
      const again = await skip(session.id).expect(200);
      expect(SkipWarmupResult.parse(again.body).plan.warmupSkipped).toBe(true);
    });

    it('moves a running warm-up to the main stage at once', async () => {
      const session = await started({ mode: 'free' });
      const record = t.store.sessions.get(session.id);
      if (!record?.plan) throw new Error('missing plan');
      record.plan = { ...record.plan, stage: 'warmup', stageTurns: 1 };
      const res = await skip(session.id).expect(200);
      expect(SkipWarmupResult.parse(res.body).plan).toMatchObject({
        stage: 'main',
        stageIndex: 2,
        stageTurns: 0,
        warmupSkipped: true,
      });
    });

    it('changes nothing once the main stage has begun', async () => {
      const session = await started({ mode: 'free' });
      const record = t.store.sessions.get(session.id);
      if (!record?.plan) throw new Error('missing plan');
      record.plan = { ...record.plan, stage: 'main', stageTurns: 3 };
      const res = await skip(session.id).expect(200);
      expect(SkipWarmupResult.parse(res.body).plan).toMatchObject({
        stage: 'main',
        stageTurns: 3,
        warmupSkipped: false,
      });
    });

    it('refuses an ended session', async () => {
      const session = await started({ mode: 'free' });
      await http().post(`/sessions/${session.id}/end`).set(USER_ID_HEADER, userId).expect(200);
      const res = await skip(session.id).expect(409);
      expect(ErrorResponse.parse(res.body).code).toBe('SESSION_ENDED');
    });

    it("is a 404 for another learner's session", async () => {
      const session = await started({ mode: 'free' });
      await skip(session.id, randomUUID()).expect(404);
    });

    it('leaves the turns as they were: a typed turn still gets a reply', async () => {
      const session = await started({ mode: 'free' });
      const turn = await postTurn(baseUrl, userId, session.id, { text: 'I like football' });
      expect(turn.status).toBe(200);
      await turn.text();
    });
  });
});
