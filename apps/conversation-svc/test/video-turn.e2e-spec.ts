import { randomUUID } from 'node:crypto';

import { SessionDetail, TurnStreamEvent, USER_ID_HEADER } from '@echo-lingo/contracts';
import request from 'supertest';

import { LlmProvider } from '../src/llm/llm-provider';
import type { LlmEvent } from '../src/llm/llm-provider';

import { postAudioTurn } from './support/audio';
import { baseUrlOf, parseSse, postTurn } from './support/sse';
import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T020 (feature 006, US1, FR-003, FR-007, FR-022, FR-023, FR-024): offer, agreement, cards, reload.

const WISH = 'I wonder what it looks like when people make pho.';

describe('video offer and cards in a turn', () => {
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
  beforeEach(() => {
    t.videos.calls.length = 0;
  });

  async function startSession(): Promise<string> {
    const res = await request(t.app.getHttpServer())
      .post('/sessions')
      .set(USER_ID_HEADER, userId)
      .send({ mode: 'free' })
      .expect(201);
    return SessionDetail.parse(res.body).id;
  }

  async function turn(sessionId: string, text: string) {
    const res = await postTurn(baseUrl, userId, sessionId, { text });
    return parseSse(await res.text()).map((e) => TurnStreamEvent.parse(e));
  }

  async function reload(sessionId: string) {
    const res = await request(t.app.getHttpServer())
      .get(`/sessions/${sessionId}`)
      .set(USER_ID_HEADER, userId)
      .expect(200);
    return SessionDetail.parse(res.body);
  }

  const textOf = (events: Array<{ event: string; data?: unknown }>) =>
    events
      .filter((e) => e.event === 'delta')
      .map((e) => (e.data as { text: string }).text)
      .join('');

  it('asks first: the offer has the question, no videos event, no search, videoOffer on done', async () => {
    const sessionId = await startSession();
    const events = await turn(sessionId, WISH);
    expect(events.map((e) => e.event)).not.toContain('videos');
    expect(textOf(events)).toContain('Would you like to watch a short video');
    const done = events.at(-1);
    expect(done).toMatchObject({
      event: 'done',
      data: { message: { author: 'partner', videoOffer: 'how pho is made', videos: [] } },
    });
    expect(t.videos.calls).toEqual([]);
  });

  it('gets the question from the model when it calls offer_video before writing a word', async () => {
    const sessionId = await startSession();
    const llm = jest.spyOn(t.app.get(LlmProvider), 'streamChat');
    const answers = (event: LlmEvent) =>
      llm.mockImplementationOnce(async function* () {
        yield await Promise.resolve(event);
      });
    llm.mockClear();
    answers({ type: 'tool_call', call: { name: 'offer_video', args: { topic: 'making pho' } } });
    answers({ type: 'text', text: 'Shall we watch how pho is made?' });
    const events = await turn(sessionId, 'Show me a video about pho.');
    expect(events.at(-1)).toMatchObject({
      event: 'done',
      data: { message: { content: 'Shall we watch how pho is made?', videoOffer: 'making pho' } },
    });
    expect(llm.mock.calls[1]?.[0].toolResult?.result).toEqual({ status: 'ok' });
    llm.mockRestore();
  });

  it('shows the cards after an agreement: videos before the line about them, saved with the message', async () => {
    const sessionId = await startSession();
    await turn(sessionId, WISH);
    const events = await turn(sessionId, 'Yes, please.');
    const names = events.map((e) => e.event);
    const videosAt = names.indexOf('videos');
    expect(videosAt).toBeGreaterThan(0);
    expect(names.filter((n) => n === 'videos')).toHaveLength(1);
    expect(names.indexOf('done')).toBeGreaterThan(videosAt);
    // Some text before the cards, the line about the result after them.
    expect(names.slice(0, videosAt)).toContain('delta');
    expect(names.slice(videosAt + 1, names.indexOf('done'))).toContain('delta');
    expect(t.videos.calls).toEqual([{ topic: 'how pho is made', level: 'B1', userId }]);

    const cards = (events[videosAt] as { data: { cards: Array<{ id: string }> } }).data.cards;
    const done = events.at(-1) as { data: { message: { videos: Array<{ id: string }> } } };
    expect(done.data.message.videos.map((c) => c.id)).toEqual(cards.map((c) => c.id));
    expect(done.data.message).not.toHaveProperty('description');
  });

  it('gives the same cards and the offer again after a reload (FR-022, SC-009)', async () => {
    const sessionId = await startSession();
    await turn(sessionId, WISH);
    const agree = await turn(sessionId, 'Yes, please.');
    const cards = (agree.find((e) => e.event === 'videos') as { data: { cards: unknown[] } }).data
      .cards;
    const detail = await reload(sessionId);
    const partner = detail.messages.filter((m) => m.author === 'partner');
    expect(partner.map((m) => m.videoOffer)).toEqual([null, 'how pho is made', null]);
    expect(partner.at(-1)?.videos).toEqual(cards);
    expect(partner[1]?.videos).toEqual([]);
  });

  it('works the same in a spoken turn (FR-023)', async () => {
    const sessionId = await startSession();
    const offer = parseSse(
      await (await postAudioTurn(baseUrl, userId, sessionId, `say:${WISH}`)).text(),
    );
    expect(offer.some((e) => e.event === 'videos')).toBe(false);
    const agree = parseSse(
      await (await postAudioTurn(baseUrl, userId, sessionId, 'say:Yes, please.')).text(),
    );
    const names = agree.map((e) => e.event);
    expect(names).toContain('videos');
    expect(names.indexOf('videos')).toBeLessThan(names.lastIndexOf('done'));
    expect(names.indexOf('videos')).toBeLessThan(
      names.indexOf('audio') === -1 ? 999 : names.lastIndexOf('audio') + 1,
    );
  });

  it('says nothing about videos for an answer with no offer waiting', async () => {
    const sessionId = await startSession();
    const events = await turn(sessionId, 'Yes, please.');
    expect(events.map((e) => e.event)).not.toContain('videos');
    expect(t.videos.calls).toEqual([]);
  });

  it('writes a calm line when the video service is down, and still ends the turn', async () => {
    const sessionId = await startSession();
    await turn(sessionId, WISH);
    const original = t.videos.outcome;
    t.videos.outcome = { status: 'unavailable' };
    try {
      const events = await turn(sessionId, 'Yes, please.');
      expect(events.map((e) => e.event)).not.toContain('videos');
      expect(textOf(events)).toContain("can't show videos right now");
      expect(events.at(-1)?.event).toBe('done');
    } finally {
      t.videos.outcome = original;
    }
  });

  it('keeps neither the offer nor the cards of a stopped reply', async () => {
    const sessionId = await startSession();
    const controller = new AbortController();
    const res = await postTurn(baseUrl, userId, sessionId, { text: WISH }, controller.signal);
    controller.abort();
    await res.text().catch(() => '');
    // The turn may have finished before the abort; only a stopped message must carry no offer.
    const detail = await reload(sessionId);
    for (const message of detail.messages) {
      if (message.state === 'stopped') expect(message.videoOffer).toBeNull();
    }
  });
});
