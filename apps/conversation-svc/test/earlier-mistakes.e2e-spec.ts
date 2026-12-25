import { randomUUID } from 'node:crypto';

import {
  CorrectionsEvent,
  MistakeList,
  SessionDetail,
  USER_ID_HEADER,
} from '@echo-lingo/contracts';
import request from 'supertest';

import { parseSse } from './support/sse';
import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T035 (feature 016, US3): the same rule broken again in a later session shows the learner's own earlier
// sentence, on the card, after a reload and in the saved list.

const FIRST = 'Yesterday I go to the supermarket.';
const AGAIN = 'Yesterday I go to the shop and buy a apple.'; // the same rule, and an article

describe('a mistake the learner made in an earlier session', () => {
  let t: TestApp;
  let user: string;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.close());
  beforeEach(() => {
    user = randomUUID();
    t.learners.correctionMode = 'balanced';
  });

  const http = () => request(t.app.getHttpServer());
  async function talk(text: string, as = user) {
    const started = await http()
      .post('/sessions')
      .set(USER_ID_HEADER, as)
      .send({ mode: 'free' })
      .expect(201);
    const { id } = SessionDetail.parse(started.body);
    const turn = await http()
      .post(`/sessions/${id}/turns`)
      .set(USER_ID_HEADER, as)
      .send({ text })
      .expect(200);
    const event = parseSse(turn.text).find((e) => e.event === 'corrections');
    return { id, cards: event ? CorrectionsEvent.parse(event.data).cards : [] };
  }
  const savedList = async (id: string) =>
    MistakeList.parse(
      (await http().get(`/sessions/${id}/mistakes`).set(USER_ID_HEADER, user).expect(200)).body,
    ).mistakes;
  const reloaded = async (id: string) => {
    const res = await http().get(`/sessions/${id}`).set(USER_ID_HEADER, user).expect(200);
    return SessionDetail.parse(res.body).messages.flatMap((message) => message.corrections);
  };

  it('is on the card word for word, and stays the same after a reload', async () => {
    const before = await talk(FIRST);
    expect(before.cards[0]).not.toHaveProperty('earlier');
    const [saved] = await savedList(before.id);
    const { id, cards } = await talk(AGAIN);
    const earlier = { said: FIRST, corrected: saved?.corrected, at: saved?.createdAt };
    expect(cards.map((c) => c.earlier)).toEqual([earlier]);
    await talk(FIRST); // a newer one does not change what was chosen (FR-024)
    expect((await reloaded(id)).map((c) => c.earlier)).toEqual([earlier]);
    expect((await savedList(id)).map((m) => m.earlier)).toEqual([earlier, undefined]);
  });

  it('is only in the saved list when the mode shows no card (FR-021)', async () => {
    await talk(FIRST);
    t.learners.correctionMode = 'fluency_first';
    const { id, cards } = await talk(AGAIN);
    expect(cards).toEqual([]);
    expect((await savedList(id))[0]?.earlier?.said).toBe(FIRST);
  });

  it('goes away when the learner says it was not a mistake', async () => {
    const before = await talk(FIRST);
    const { id } = await talk(AGAIN);
    const [saved] = await savedList(before.id);
    await http()
      .post(`/sessions/${before.id}/mistakes/${saved?.id}/dismiss`)
      .set(USER_ID_HEADER, user)
      .expect(204);
    expect((await reloaded(id))[0]).not.toHaveProperty('earlier');
    expect((await talk(AGAIN)).cards[0]?.earlier?.said).toBe(AGAIN); // the next latest one
  });

  it('is never the mistake of another learner', async () => {
    await talk(FIRST, randomUUID());
    expect((await talk(AGAIN)).cards[0]).not.toHaveProperty('earlier');
  });
});
