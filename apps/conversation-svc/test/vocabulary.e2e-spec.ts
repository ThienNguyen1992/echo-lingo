import { randomUUID } from 'node:crypto';

import {
  SessionDetail,
  SessionPage,
  SessionSummary,
  TurnStreamEvent,
  USER_ID_HEADER,
} from '@echo-lingo/contracts';
import request from 'supertest';

import { FAKE_TRIGGERS } from '../src/llm/fake-llm.provider';
import { LlmProvider } from '../src/llm/llm-provider';
import type { LlmRequest } from '../src/llm/llm-provider';

import { postAudioTurn } from './support/audio';
import { baseUrlOf, parseSse, postTurn } from './support/sse';
import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T037 (feature 005, US2): end-to-end target word tracking in conversation-svc.

describe('target word tracking (e2e)', () => {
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

  function libraryId(slug: string): string {
    const topic = [...t.store.topics.values()].find((row) => row.slug === slug);
    if (!topic) throw new Error(`missing preset ${slug}`);
    return topic.id;
  }

  async function startHotelTopic(user = userId): Promise<SessionDetail> {
    const topicId = libraryId('checking-in-at-a-hotel');
    const res = await http()
      .post('/sessions')
      .set(USER_ID_HEADER, user)
      .send({ mode: 'topic', topicId })
      .expect(201);
    return SessionDetail.parse(res.body);
  }

  function spyLlmRequests(): LlmRequest[] {
    const requests: LlmRequest[] = [];
    const llm = t.app.get(LlmProvider);
    const stream = llm.streamChat.bind(llm);
    jest.spyOn(llm, 'streamChat').mockImplementation((req, signal) => {
      requests.push(req);
      return stream(req, signal);
    });
    return requests;
  }

  it('tracks words in text and audio turns before replies and updates reply hints', async () => {
    const session = await startHotelTopic();
    const total = session.topic?.targetWords.length ?? 0;
    expect(total).toBeGreaterThanOrEqual(6);
    const requests = spyLlmRequests();

    // 1. Typed turn uses "reservation" and "check in" (inflected).
    const res1 = await postTurn(baseUrl, userId, session.id, {
      text: 'I booked a room, my reservation is under Lan and I am checking in.',
    });
    expect(res1.status).toBe(200);
    const events1 = parseSse(await res1.text()).map((e) => TurnStreamEvent.parse(e));
    const vocabIndex = events1.findIndex((e) => e.event === 'vocab');
    const firstDeltaIndex = events1.findIndex((e) => e.event === 'delta');
    expect(vocabIndex).toBeGreaterThan(0);
    expect(vocabIndex).toBeLessThan(firstDeltaIndex);
    expect(events1[vocabIndex]).toMatchObject({
      event: 'vocab',
      data: { words: ['reservation', 'check in'] },
    });

    const hint1 = requests.at(-1)?.systemInstruction ?? '';
    expect(hint1).toContain('Words the learner has not used yet:');
    expect(hint1).toContain('passport');
    expect(hint1).not.toMatch(/Words the learner has not used yet:[^\n]*reservation/);
    expect(hint1).not.toMatch(/Words the learner has not used yet:[^\n]*check in/);

    // 2. Spoken turn (fake STT) repeats "reservation" and uses "passport" for the first time.
    const res2 = await postAudioTurn(
      baseUrl,
      userId,
      session.id,
      'say:Here is my reservation and my passport.',
    );
    expect(res2.status).toBe(200);
    const events2 = parseSse(await res2.text()).map((e) => TurnStreamEvent.parse(e));
    expect(events2.find((e) => e.event === 'vocab')).toMatchObject({
      event: 'vocab',
      data: { words: ['passport'] },
    });
    expect(events2.findIndex((e) => e.event === 'vocab')).toBeLessThan(
      events2.findIndex((e) => e.event === 'delta'),
    );

    // 3. Using the rest of the words clears the unused-word hint.
    await (
      await postTurn(baseUrl, userId, session.id, {
        text: 'I need a single room, a key card, wifi, breakfast on my floor, and a pleasant stay.',
      })
    ).text();
    const hintFinal = requests.at(-1)?.systemInstruction ?? '';
    expect(hintFinal).not.toContain('Words the learner has not used yet:');
  });

  it('keeps ticks on stopped replies, restores usedWords on reload, and reports targetWords in summary/end', async () => {
    const session = await startHotelTopic();
    const total = session.topic?.targetWords.length ?? 0;

    // Stopped reply still keeps any target words used in the learner message.
    const res1 = await postTurn(baseUrl, userId, session.id, {
      text: `What is the wifi password and my reservation? ${FAKE_TRIGGERS.FAIL_AFTER_TEXT}`,
    });
    const events1 = parseSse(await res1.text()).map((e) => TurnStreamEvent.parse(e));
    expect(events1.find((e) => e.event === 'vocab')).toMatchObject({
      event: 'vocab',
      data: { words: ['reservation', 'wifi'] },
    });
    expect(events1.some((e) => e.event === 'error')).toBe(true);

    const detail = SessionDetail.parse(
      (await http().get(`/sessions/${session.id}`).set(USER_ID_HEADER, userId).expect(200)).body,
    );
    expect(detail.targetWords).toEqual({ used: 2, total });
    expect(detail.usedWords.map((u) => u.word)).toEqual(['reservation', 'wifi']);
    const firstLearner = detail.messages.find((m) => m.author === 'learner');
    expect(detail.usedWords[0]?.messageId).toBe(firstLearner?.id);

    // Free talk emits no vocab and keeps targetWords = null.
    const freeRes = await http()
      .post('/sessions')
      .set(USER_ID_HEADER, userId)
      .send({ mode: 'free' })
      .expect(201);
    const freeSession = SessionDetail.parse(freeRes.body);
    const freeTurn = await postTurn(baseUrl, userId, freeSession.id, {
      text: 'I have a reservation and a passport.',
    });
    const freeEvents = parseSse(await freeTurn.text()).map((e) => TurnStreamEvent.parse(e));
    expect(freeEvents.some((e) => e.event === 'vocab')).toBe(false);

    const list = SessionPage.parse(
      (await http().get('/sessions').set(USER_ID_HEADER, userId).expect(200)).body,
    );
    expect(list.items.find((s) => s.id === session.id)?.targetWords).toEqual({ used: 2, total });
    expect(list.items.find((s) => s.id === freeSession.id)?.targetWords).toBeNull();

    const endedTopic = SessionSummary.parse(
      (await http().post(`/sessions/${session.id}/end`).set(USER_ID_HEADER, userId).expect(200))
        .body,
    );
    expect(endedTopic.targetWords).toEqual({ used: 2, total });
  });
});
