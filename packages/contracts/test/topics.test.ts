import { describe, expect, it } from 'vitest';

import {
  CreateSessionRequest,
  CreateTopicDraftRequest,
  CreateTopicRequest,
  SERVER_EVENTS,
  ServerPayloads,
  SessionDetail,
  SessionSummary,
  TargetWord,
  Topic,
  TOPIC_CATEGORIES,
  TOPIC_LIMITS,
  TopicCategory,
  TopicDraft,
  TopicListQuery,
  topicLevelOf,
  TopicPage,
  TopicScenario,
  TopicSnapshot,
  TurnStreamEvent,
} from '../src/index.js';

// T006 (feature 005): topic shapes shared by conversation-svc, the gateway and the web.

const ID = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11';
const SCENARIO = {
  partnerRole: 'a friendly receptionist at the Riverside Hotel',
  learnerRole: 'a guest arriving after a long flight',
  setting: 'The hotel lobby late in the evening; the guest has a booking for two nights.',
  goals: ['Check in to your room', 'Ask what time breakfast is served'],
};
const WORDS = ['reservation', 'passport', 'check in', 'key card', 'breakfast', 'elevator'].map(
  (text) => ({ text, forms: [] }),
);
const DRAFT = {
  title: 'Checking in at a hotel',
  summaryVi: 'Nhận phòng khách sạn sau chuyến bay dài.',
  category: 'situations',
  level: 'B1',
  scenario: SCENARIO,
  targetWords: WORDS,
} as const;

const repeat = (n: number) => 'x'.repeat(n);

describe('TopicScenario (data-model.md TopicScenario)', () => {
  it('accepts a valid scenario', () => {
    expect(TopicScenario.parse(SCENARIO)).toEqual(SCENARIO);
  });

  it.each([
    ['partnerRole', repeat(TOPIC_LIMITS.role.max + 1)],
    ['learnerRole', 'x'],
    ['setting', 'too short'],
    ['setting', repeat(TOPIC_LIMITS.setting.max + 1)],
    ['goals', ['only one goal']],
    ['goals', ['one', 'two', 'three', 'four', 'five'].map((g) => `${g} goal`)],
    ['goals', ['ok goal', 'no']],
  ])('refuses %s = %j', (field, value) => {
    expect(TopicScenario.safeParse({ ...SCENARIO, [field]: value }).success).toBe(false);
  });

  it('trims text fields', () => {
    expect(TopicScenario.parse({ ...SCENARIO, partnerRole: '  a waiter  ' }).partnerRole).toBe(
      'a waiter',
    );
  });
});

describe('TargetWord (data-model.md TargetWord)', () => {
  it('stores the text in lower case and defaults forms to none', () => {
    expect(TargetWord.parse({ text: ' Check In ' })).toEqual({ text: 'check in', forms: [] });
  });

  it('accepts apostrophes, hyphens and listed irregular forms', () => {
    expect(TargetWord.parse({ text: "o'clock", forms: [] }).text).toBe("o'clock");
    expect(TargetWord.parse({ text: 'check-out', forms: [] }).text).toBe('check-out');
    expect(TargetWord.parse({ text: 'buy', forms: ['Bought'] }).forms).toEqual(['bought']);
  });

  it.each(['', 'four words in here', 'wi-fi!', '42', repeat(41), 'café'])('refuses %j', (text) => {
    expect(TargetWord.safeParse({ text, forms: [] }).success).toBe(false);
  });

  it('refuses more than 6 forms', () => {
    const forms = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    expect(TargetWord.safeParse({ text: 'go', forms }).success).toBe(false);
  });
});

describe('TopicDraft', () => {
  it('accepts a draft with 2–4 goals and 6–10 different words', () => {
    expect(TopicDraft.parse(DRAFT).targetWords).toHaveLength(6);
  });

  it('refuses fewer than 6 or more than 10 words, and repeated words', () => {
    expect(TopicDraft.safeParse({ ...DRAFT, targetWords: WORDS.slice(0, 5) }).success).toBe(false);
    const eleven = Array.from({ length: 11 }, (_, i) => ({
      text: `word${'s'.repeat(i)}`,
      forms: [],
    }));
    expect(TopicDraft.safeParse({ ...DRAFT, targetWords: eleven }).success).toBe(false);
    const repeated = [...WORDS.slice(0, 5), { text: 'Passport', forms: [] }];
    expect(TopicDraft.safeParse({ ...DRAFT, targetWords: repeated }).success).toBe(false);
  });

  it('refuses a title or summary outside its limits and C2 as a topic level', () => {
    expect(TopicDraft.safeParse({ ...DRAFT, title: 'Hi' }).success).toBe(false);
    expect(TopicDraft.safeParse({ ...DRAFT, summaryVi: repeat(161) }).success).toBe(false);
    expect(TopicDraft.safeParse({ ...DRAFT, level: 'C2' }).success).toBe(false);
  });

  it('CreateTopicRequest accepts copiedFrom and refuses unknown fields', () => {
    expect(CreateTopicRequest.parse({ ...DRAFT, copiedFrom: ID }).copiedFrom).toBe(ID);
    expect(CreateTopicRequest.safeParse({ ...DRAFT, ownerId: ID }).success).toBe(false);
  });
});

describe('CreateTopicDraftRequest (data-model.md topics.request, topics.level)', () => {
  it('accepts 3–200 characters in English or Vietnamese', () => {
    expect(
      CreateTopicDraftRequest.parse({ request: 'trả lại điện thoại hỏng', level: 'B1' }).request,
    ).toBe('trả lại điện thoại hỏng');
  });

  it.each([
    [{ request: 'hi', level: 'B1' }],
    [{ request: repeat(201), level: 'B1' }],
    [{ request: 'returning a phone', level: 'C2' }],
    [{ request: 'returning a phone', level: 'B1', extra: 1 }],
  ])('refuses %j', (body) => {
    expect(CreateTopicDraftRequest.safeParse(body).success).toBe(false);
  });
});

describe('topicLevelOf', () => {
  it('treats a C2 learner as C1 and keeps other levels', () => {
    expect(topicLevelOf('C2')).toBe('C1');
    expect(topicLevelOf('A2')).toBe('A2');
  });
});

describe('lists and topics', () => {
  const card = {
    id: ID,
    kind: 'library',
    title: DRAFT.title,
    summaryVi: DRAFT.summaryVi,
    category: 'situations',
    level: 'B1',
    targetWordCount: 6,
    createdAt: '2026-12-12T08:00:00.000Z',
  } as const;

  it('TopicPage has 24 items per page', () => {
    expect(TopicPage.parse({ items: [card], page: 1, pageSize: 24, total: 1 }).items).toHaveLength(
      1,
    );
    expect(TopicPage.safeParse({ items: [], page: 1, pageSize: 20, total: 0 }).success).toBe(false);
  });

  it('Topic adds the scenario, words and request', () => {
    const topic = { ...card, scenario: SCENARIO, targetWords: WORDS, request: null };
    expect(Topic.parse(topic).scenario.goals).toHaveLength(2);
  });

  it('TopicListQuery coerces the page, accepts all 8 categories and limits the search text', () => {
    expect(TOPIC_CATEGORIES).toEqual([
      'everyday',
      'situations',
      'work_study',
      'travel',
      'health',
      'technology',
      'culture',
      'society',
    ]);
    for (const category of TOPIC_CATEGORIES) {
      expect(TopicCategory.parse(category)).toBe(category);
    }
    expect(TopicListQuery.parse({ page: '2', level: 'B1' })).toEqual({ page: 2, level: 'B1' });
    expect(TopicListQuery.parse({})).toEqual({ page: 1 });
    expect(TopicListQuery.safeParse({ q: repeat(61) }).success).toBe(false);
    expect(TopicListQuery.safeParse({ category: 'sports' }).success).toBe(false);
  });
});

describe('sessions with a topic', () => {
  const summary = {
    id: ID,
    mode: 'topic',
    status: 'open',
    cefrLevel: 'B1',
    startedAt: '2026-12-12T08:00:00.000Z',
    endedAt: null,
    durationSec: null,
    turnCount: 0,
  } as const;

  it('CreateSessionRequest needs a topicId for topic modes only', () => {
    expect(CreateSessionRequest.parse({ mode: 'topic', topicId: ID })).toEqual({
      mode: 'topic',
      topicId: ID,
    });
    expect(CreateSessionRequest.parse({ mode: 'custom', topicId: ID }).mode).toBe('custom');
    expect(CreateSessionRequest.safeParse({ mode: 'topic' }).success).toBe(false);
    expect(CreateSessionRequest.safeParse({ mode: 'custom', topicId: 'nope' }).success).toBe(false);
    expect(CreateSessionRequest.safeParse({ mode: 'free', topicId: ID }).success).toBe(false);
    expect(CreateSessionRequest.safeParse({ mode: 'image' }).success).toBe(false);
  });

  it('SessionSummary defaults the topic fields to null (free talk, older rows)', () => {
    expect(SessionSummary.parse(summary)).toMatchObject({
      topicTitle: null,
      topicKind: null,
      targetWords: null,
    });
    const withTopic = SessionSummary.parse({
      ...summary,
      topicTitle: DRAFT.title,
      topicKind: 'library',
      targetWords: { used: 2, total: 6 },
    });
    expect(withTopic.targetWords).toEqual({ used: 2, total: 6 });
  });

  it('SessionDetail carries the snapshot and the used words', () => {
    const snapshot = TopicSnapshot.parse({ ...DRAFT, kind: 'library' });
    const detail = SessionDetail.parse({
      ...summary,
      messages: [],
      topic: snapshot,
      usedWords: [{ word: 'passport', messageId: ID }],
    });
    expect(detail.topic?.scenario.partnerRole).toBe(SCENARIO.partnerRole);
    expect(SessionDetail.parse({ ...summary, messages: [] })).toMatchObject({
      topic: null,
      usedWords: [],
    });
  });

  it('the turn stream has a vocab event with at least one word', () => {
    expect(TurnStreamEvent.parse({ event: 'vocab', data: { words: ['check in'] } })).toEqual({
      event: 'vocab',
      data: { words: ['check in'] },
    });
    expect(TurnStreamEvent.safeParse({ event: 'vocab', data: { words: [] } }).success).toBe(false);
  });

  it('vocab:used names the session; session:ended carries the word count', () => {
    const vocab = ServerPayloads[SERVER_EVENTS.VOCAB_USED];
    expect(vocab.safeParse({ sessionId: ID, words: ['passport'] }).success).toBe(true);
    expect(vocab.safeParse({ words: ['passport'] }).success).toBe(false);
    const ended = ServerPayloads[SERVER_EVENTS.SESSION_ENDED];
    expect(ended.parse({ sessionId: ID, durationSec: 60, turnCount: 3 }).targetWords).toBeNull();
    expect(
      ended.parse({
        sessionId: ID,
        durationSec: 60,
        turnCount: 3,
        targetWords: { used: 4, total: 8 },
      }).targetWords,
    ).toEqual({ used: 4, total: 8 });
  });
});
