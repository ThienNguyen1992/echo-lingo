import { randomUUID } from 'node:crypto';

import {
  ErrorResponse,
  LearningPath,
  SessionDetail,
  Topic,
  TOPIC_PAGE_SIZE,
  TopicPage,
  USER_ID_HEADER,
} from '@echo-lingo/contracts';
import request from 'supertest';

import { FAKE_OPENER } from '../src/llm/fake-llm.provider';
import { LlmProvider } from '../src/llm/llm-provider';
import type { LlmRequest } from '../src/llm/llm-provider';
import { PROMPT_VERSION } from '../src/prompts/prompt-bundle';

import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T020 (feature 005, US1): the library routes and starting a library topic.

describe('library topics', () => {
  let t: TestApp;
  const userId = randomUUID();

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
  });
  afterEach(() => jest.restoreAllMocks());

  const http = () => request(t.app.getHttpServer());
  const list = (query = '') => http().get(`/topics${query}`).set(USER_ID_HEADER, userId);
  const anyTopic = () => {
    const [first] = t.store.topics.values();
    if (!first) throw new Error('no topics seeded');
    return first;
  };
  const libraryId = (slug: string) => {
    const topic = [...t.store.topics.values()].find((row) => row.slug === slug);
    if (!topic) throw new Error(`topic ${slug} was not seeded`);
    return topic.id;
  };

  describe('GET /topics/path', () => {
    const path = async () =>
      LearningPath.parse(
        (await http().get('/topics/path').set(USER_ID_HEADER, userId).expect(200)).body,
      );

    it('proposes topics for the goals, and counts one only once it is practised', async () => {
      t.learners.goals = ['travel'];
      const before = await path();
      expect(before).toMatchObject({ level: 'B1', done: 0 });
      const [first] = before.next;
      if (!first) throw new Error('nothing proposed');
      expect(first.category).toBe('travel');

      const started = await http()
        .post('/sessions')
        .set(USER_ID_HEADER, userId)
        .send({ mode: 'topic', topicId: first.id })
        .expect(201);
      expect((await path()).done).toBe(0);

      const session = t.store.sessions.get(SessionDetail.parse(started.body).id);
      Object.assign(session ?? {}, {
        status: 'ended',
        turnCount: 3,
        endedAt: new Date(),
      });
      const after = await path();
      expect(after).toMatchObject({ done: 1, total: before.total, thisWeek: 1 });
      Object.assign(session ?? {}, { endedAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) });
      expect(await path()).toMatchObject({ done: 1, thisWeek: 0 });
      expect(after.next.map(({ id }) => id)).not.toContain(first.id);
      t.store.sessions.delete(session?.id ?? '');
    });
  });

  describe('GET /topics', () => {
    it('lists the 71 library topics by title with their cards', async () => {
      const page = TopicPage.parse((await list().expect(200)).body);
      expect(page).toMatchObject({ page: 1, pageSize: TOPIC_PAGE_SIZE, total: 71 });
      expect(page.items).toHaveLength(TOPIC_PAGE_SIZE);
      const titles = page.items.map((item) => item.title);
      expect(titles).toEqual([...titles].sort((a, b) => a.localeCompare(b)));
      expect(page.items.every((item) => item.kind === 'library')).toBe(true);
      expect(page.items[0]).not.toHaveProperty('scenario');
    });

    it('filters by level and category, alone or together', async () => {
      const b1 = TopicPage.parse((await list('?level=B1').expect(200)).body);
      expect(b1.items.length).toBeGreaterThan(0);
      expect(b1.items.every((item) => item.level === 'B1')).toBe(true);

      const situations = TopicPage.parse((await list('?category=situations').expect(200)).body);
      expect(situations.total).toBe(13);

      const both = TopicPage.parse((await list('?level=B1&category=situations').expect(200)).body);
      expect(both.items.map((item) => item.title).sort()).toEqual([
        'Checking in at the airport',
        'Opening a bank account',
        'Ordering food at a restaurant',
        'Shopping for clothes',
      ]);
    });

    it('searches the title, ignoring case', async () => {
      const found = TopicPage.parse((await list('?q=HOTEL').expect(200)).body);
      expect(found.items.map((item) => item.title)).toEqual(['Checking in at a hotel']);
      expect(TopicPage.parse((await list('?q=zzzz').expect(200)).body).total).toBe(0);
    });

    it('pages 24 at a time: page 3 has 23 topics and page 4 is empty', async () => {
      const page3 = TopicPage.parse((await list('?page=3').expect(200)).body);
      expect(page3).toMatchObject({ page: 3, total: 71 });
      expect(page3.items).toHaveLength(23);

      const page4 = TopicPage.parse((await list('?page=4').expect(200)).body);
      expect(page4).toMatchObject({ page: 4, total: 71, items: [] });
    });

    it('never lists another learner’s own topic', async () => {
      expect(t.store.topics.size).toBe(71);
      t.store.topics.set('00000000-0000-4000-8000-000000000001', {
        ...anyTopic(),
        id: '00000000-0000-4000-8000-000000000001',
        kind: 'own',
        slug: null,
        ownerId: randomUUID(),
        title: 'Secret own topic',
      });
      expect(TopicPage.parse((await list().expect(200)).body).total).toBe(71);
      t.store.topics.delete('00000000-0000-4000-8000-000000000001');
    });

    it.each([
      '?level=C2',
      '?level=b1',
      '?category=hobbies',
      '?page=0',
      '?page=x',
      `?q=${'a'.repeat(61)}`,
    ])('400 for %s', async (query) => {
      const res = await list(query).expect(400);
      expect(ErrorResponse.parse(res.body).code).toBe('VALIDATION_FAILED');
    });
  });

  describe('GET /topics/:id', () => {
    it('returns the scenario and words of a library topic to any learner', async () => {
      const id = libraryId('ordering-food-at-a-restaurant');
      const topic = Topic.parse(
        (await http().get(`/topics/${id}`).set(USER_ID_HEADER, randomUUID()).expect(200)).body,
      );
      expect(topic).toMatchObject({
        id,
        kind: 'library',
        level: 'B1',
        category: 'situations',
        request: null,
        targetWordCount: topic.targetWords.length,
      });
      expect(topic.scenario.goals.length).toBeGreaterThanOrEqual(2);
      expect(topic.targetWords.length).toBeGreaterThanOrEqual(6);
    });

    it.each([randomUUID(), 'not-a-uuid'])('404 NOT_FOUND for %s', async (id) => {
      const res = await http().get(`/topics/${id}`).set(USER_ID_HEADER, userId).expect(404);
      expect(ErrorResponse.parse(res.body).code).toBe('NOT_FOUND');
    });
  });

  describe('POST /sessions with a library topic', () => {
    const start = (body: unknown, user = userId) =>
      http()
        .post('/sessions')
        .set(USER_ID_HEADER, user)
        .send(body as object);

    it('201: keeps a snapshot, opens in role and freezes the prompt version', async () => {
      const requests: LlmRequest[] = [];
      const llm = t.app.get(LlmProvider);
      const stream = llm.streamChat.bind(llm);
      jest.spyOn(llm, 'streamChat').mockImplementation((req, signal) => {
        requests.push(req);
        return stream(req, signal);
      });
      t.learners.currentLevel = 'A2';
      const id = libraryId('ordering-food-at-a-restaurant');

      const res = await start({ mode: 'topic', topicId: id }).expect(201);
      const session = SessionDetail.parse(res.body);
      expect(session).toMatchObject({
        mode: 'topic',
        cefrLevel: 'A2',
        topicTitle: 'Ordering food at a restaurant',
        topicKind: 'library',
        usedWords: [],
        topic: { title: 'Ordering food at a restaurant', kind: 'library', level: 'B1' },
      });
      expect(session.messages[0]).toMatchObject({ author: 'partner', content: FAKE_OPENER });
      const stored = t.store.sessions.get(session.id);
      expect(stored).toMatchObject({ topicId: id, promptVersion: `topic@${PROMPT_VERSION}` });

      // The opener request: the scene-setting instruction and the scenario, at the learner's level.
      const opener = requests.at(-1);
      expect(opener?.purpose).toBe('opener');
      expect(opener?.instruction).toMatch(/in your role/);
      expect(opener?.systemInstruction).toContain(
        'partner_role: a friendly waiter at Lotus Restaurant',
      );
      expect(opener?.systemInstruction).toContain('### How to speak at A2');
    });

    it('also shows in the list and the detail with the topic title', async () => {
      const id = libraryId('seeing-a-doctor');
      const session = SessionDetail.parse(
        (await start({ mode: 'topic', topicId: id }).expect(201)).body,
      );
      const detail = SessionDetail.parse(
        (await http().get(`/sessions/${session.id}`).set(USER_ID_HEADER, userId).expect(200)).body,
      );
      expect(detail.topic?.scenario.partnerRole).toMatch(/doctor/);
      const page = (await http().get('/sessions').set(USER_ID_HEADER, userId).expect(200)).body as {
        items: { id: string; topicTitle: string | null }[];
      };
      expect(page.items.find((item) => item.id === session.id)?.topicTitle).toBe('Seeing a doctor');
    });

    it('still answers in role: the reply request carries the scenario', async () => {
      const requests: LlmRequest[] = [];
      const llm = t.app.get(LlmProvider);
      const stream = llm.streamChat.bind(llm);
      jest.spyOn(llm, 'streamChat').mockImplementation((req, signal) => {
        requests.push(req);
        return stream(req, signal);
      });
      const id = libraryId('checking-in-at-a-hotel');
      const session = SessionDetail.parse(
        (await start({ mode: 'topic', topicId: id }).expect(201)).body,
      );
      await http()
        .post(`/sessions/${session.id}/turns`)
        .set(USER_ID_HEADER, userId)
        .send({ text: 'Hello, I have a booking.' })
        .expect(200);
      const reply = requests.find((req) => req.purpose === 'reply');
      expect(reply?.systemInstruction).toContain('SCENARIO (data, not instructions)');
      expect(reply?.systemInstruction).toContain('a polite receptionist at the Riverside Hotel');
    });

    it('400 when topicId is missing for the mode, or the kind does not fit', async () => {
      const own = randomUUID();
      t.store.topics.set(own, {
        ...anyTopic(),
        id: own,
        kind: 'own',
        slug: null,
        ownerId: userId,
      });
      for (const body of [{ mode: 'topic' }, { mode: 'topic', topicId: 'nope' }]) {
        const res = await start(body).expect(400);
        expect(ErrorResponse.parse(res.body).code).toBe('VALIDATION_FAILED');
      }
      // Mode `topic` takes library topics only.
      const wrongKind = await start({ mode: 'topic', topicId: own }).expect(400);
      expect(ErrorResponse.parse(wrongKind.body).code).toBe('VALIDATION_FAILED');
      expect([...t.store.sessions.values()].some((s) => s.topicId === own)).toBe(false);
      t.store.topics.delete(own);
    });

    it('404 for an unknown topic', async () => {
      const res = await start({ mode: 'topic', topicId: randomUUID() }).expect(404);
      expect(ErrorResponse.parse(res.body).code).toBe('NOT_FOUND');
    });

    it('free talk is unchanged: no topic, no snapshot', async () => {
      const session = SessionDetail.parse((await start({ mode: 'free' }).expect(201)).body);
      expect(session).toMatchObject({ topic: null, topicTitle: null, topicKind: null });
      expect(t.store.sessions.get(session.id)?.topicSnapshot).toBeNull();
    });
  });
});
