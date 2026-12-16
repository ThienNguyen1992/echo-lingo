import { randomUUID } from 'node:crypto';

import { MistakeList, SessionDetail, USER_ID_HEADER } from '@echo-lingo/contracts';
import request from 'supertest';

import { baseUrlOf, postTurn } from './support/sse';
import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T039 (feature 012, US5): the mistakes of a session in every mode, "not a mistake", and who may
// see them (FR-019, FR-020, FR-021).

describe('mistakes of a session', () => {
  let t: TestApp;
  let baseUrl: string;
  const userId = randomUUID();

  beforeAll(async () => {
    t = await createTestApp();
    baseUrl = await baseUrlOf(t.app);
  });

  beforeEach(() => {
    t.learners.correctionMode = 'fluency_first';
  });

  afterAll(async () => {
    await t.close();
  });

  const as = (owner: string) => ({ [USER_ID_HEADER]: owner });

  async function startSession(): Promise<string> {
    const res = await request(t.app.getHttpServer())
      .post('/sessions')
      .set(as(userId))
      .send({ mode: 'free' })
      .expect(201);
    return SessionDetail.parse(res.body).id;
  }

  async function say(sessionId: string, text: string): Promise<void> {
    const res = await postTurn(baseUrl, userId, sessionId, { text, voice: false });
    expect(res.status).toBe(200);
    await res.text();
  }

  const list = (sessionId: string, owner = userId) =>
    request(t.app.getHttpServer()).get(`/sessions/${sessionId}/mistakes`).set(as(owner));
  const dismiss = (sessionId: string, mistakeId: string, owner = userId) =>
    request(t.app.getHttpServer())
      .post(`/sessions/${sessionId}/mistakes/${mistakeId}/dismiss`)
      .set(as(owner));

  it('lists every mistake of the session, also the ones no card was shown for, in message order', async () => {
    const id = await startSession();
    await say(id, 'Yesterday I go to the shop and buy a apple.'); // two mistakes
    await say(id, 'I like music.'); // none
    await say(id, "She don't like coffee."); // one
    const res = await list(id).expect(200);
    const body = MistakeList.parse(res.body);
    expect(body.sessionId).toBe(id);
    expect(body.mistakes.map((m) => [m.category, m.wrong])).toEqual([
      ['tense', 'I go'],
      ['article', 'a apple'],
      ['subject_verb_agreement', "don't"],
    ]);
    expect(body.mistakes.every((m) => !m.cardShown && m.mode === 'fluency_first')).toBe(true);
    expect(body.mistakes[0]).toMatchObject({
      said: 'Yesterday I go to the shop and buy a apple.',
      kind: 'grammar',
      changesMeaning: true,
      dismissed: false,
    });
    expect(body.mistakes[2]?.said).toBe("She don't like coffee.");
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('keeps the mode each message was sent in and whether a card was shown', async () => {
    const id = await startSession();
    await say(id, 'Yesterday I go to the supermarket.');
    t.learners.correctionMode = 'balanced';
    await say(id, 'Yesterday I go to the supermarket.');
    const { mistakes } = MistakeList.parse((await list(id).expect(200)).body);
    expect(mistakes.map((m) => [m.mode, m.cardShown])).toEqual([
      ['fluency_first', false],
      ['balanced', true],
    ]);
  });

  it('answers an empty list for a session without mistakes', async () => {
    const id = await startSession();
    await say(id, 'I like music.');
    const body = MistakeList.parse((await list(id).expect(200)).body);
    expect(body.mistakes).toEqual([]);
  });

  it('is not readable by another learner, and an unknown session is 404', async () => {
    const id = await startSession();
    await say(id, 'Yesterday I go to the supermarket.');
    await list(id, randomUUID()).expect(404);
    await list(randomUUID()).expect(404);
  });

  describe('"this is not a mistake"', () => {
    async function oneMistake(): Promise<{ id: string; mistakeId: string }> {
      const id = await startSession();
      await say(id, "She don't like coffee.");
      const { mistakes } = MistakeList.parse((await list(id).expect(200)).body);
      return { id, mistakeId: mistakes[0]?.id ?? '' };
    }

    it('marks it dismissed once; asking again is also 204 and changes nothing', async () => {
      const { id, mistakeId } = await oneMistake();
      await dismiss(id, mistakeId).expect(204);
      const first = t.store.mistakes.find((m) => m.id === mistakeId)?.dismissedAt;
      expect(first).toBeInstanceOf(Date);
      await dismiss(id, mistakeId).expect(204);
      expect(t.store.mistakes.find((m) => m.id === mistakeId)?.dismissedAt).toEqual(first);
      const { mistakes } = MistakeList.parse((await list(id).expect(200)).body);
      expect(mistakes[0]?.dismissed).toBe(true);
    });

    it('a dismissed mistake no longer makes the same kind count as repeated', async () => {
      t.learners.correctionMode = 'balanced';
      const { id, mistakeId } = await oneMistake(); // first small mistake: hidden, saved
      await dismiss(id, mistakeId).expect(204);
      const res = await postTurn(baseUrl, userId, id, {
        text: "She don't like coffee.",
        voice: false,
      });
      expect(await res.text()).not.toContain('event: corrections');
    });

    it('is 404 for an unknown mistake, a malformed id and a mistake of another session', async () => {
      const { id, mistakeId } = await oneMistake();
      await dismiss(id, randomUUID()).expect(404);
      await dismiss(id, 'not-an-id').expect(404);
      const other = await startSession();
      await dismiss(other, mistakeId).expect(404);
      expect(t.store.mistakes.find((m) => m.id === mistakeId)?.dismissedAt).toBeNull();
    });

    it('is 404 for another learner, who also changes nothing', async () => {
      const { id, mistakeId } = await oneMistake();
      await dismiss(id, mistakeId, randomUUID()).expect(404);
      expect(t.store.mistakes.find((m) => m.id === mistakeId)?.dismissedAt).toBeNull();
    });

    it('shows the card as dismissed when the session is read again', async () => {
      t.learners.correctionMode = 'balanced';
      const id = await startSession();
      await say(id, 'Yesterday I go to the supermarket.');
      const { mistakes } = MistakeList.parse((await list(id).expect(200)).body);
      await dismiss(id, mistakes[0]?.id ?? '').expect(204);
      const session = SessionDetail.parse(
        (await request(t.app.getHttpServer()).get(`/sessions/${id}`).set(as(userId)).expect(200))
          .body,
      );
      const learner = session.messages.find((m) => m.author === 'learner');
      expect(learner?.corrections.map((c) => c.dismissed)).toEqual([true]);
    });
  });
});
