import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

import { SessionDetail, TurnStreamEvent, USER_ID_HEADER } from '@echo-lingo/contracts';
import request from 'supertest';

import { MistakeAnalyser } from '../src/corrections/mistake-analyser';
import { FAKE_TRIGGERS } from '../src/llm/fake-llm.provider';

import { baseUrlOf, parseSse, postTurn } from './support/sse';
import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T024 (feature 012, US1): the turn stream carries the `corrections` event before `done`, the
// session read after a reload still has the cards, and another learner cannot see them.

describe('correction cards over the turn stream and the session', () => {
  let t: TestApp;
  let baseUrl: string;
  const userId = randomUUID();

  beforeAll(async () => {
    t = await createTestApp();
    baseUrl = await baseUrlOf(t.app);
  });

  beforeEach(() => {
    t.learners.correctionMode = 'balanced';
  });

  afterAll(async () => {
    await t.close();
  });

  async function startSession(owner = userId): Promise<string> {
    const res = await request(t.app.getHttpServer())
      .post('/sessions')
      .set(USER_ID_HEADER, owner)
      .send({ mode: 'free' })
      .expect(201);
    return SessionDetail.parse(res.body).id;
  }

  async function say(sessionId: string, text: string, voice = false): Promise<TurnStreamEvent[]> {
    const res = await postTurn(baseUrl, userId, sessionId, { text, voice });
    expect(res.status).toBe(200);
    return parseSse(await res.text()).map((e) => TurnStreamEvent.parse(e));
  }

  const names = (events: TurnStreamEvent[]) => events.map((e) => e.event);

  function detail(sessionId: string, owner = userId) {
    return request(t.app.getHttpServer()).get(`/sessions/${sessionId}`).set(USER_ID_HEADER, owner);
  }

  /** The cards are free to come anywhere in the reply, but the page has the message before them. */
  function expectCardsInTurn(order: string[]): void {
    expect(order.filter((n) => n === 'corrections')).toHaveLength(1);
    expect(order.indexOf('corrections')).toBeGreaterThan(order.indexOf('accepted'));
    expect(order.indexOf('corrections')).toBeLessThan(order.indexOf('done'));
  }

  it('sends the card of an important mistake once, before done', async () => {
    const id = await startSession();
    const events = await say(id, 'Yesterday I go to the supermarket.');
    expectCardsInTurn(names(events));
    const sent = events.find((e) => e.event === 'corrections');
    if (sent?.event !== 'corrections') throw new Error('no corrections event');
    expect(sent.data.hiddenCount).toBe(0);
    expect(sent.data.cards).toHaveLength(1);
    expect(sent.data.cards[0]).toMatchObject({
      said: 'Yesterday I go to the supermarket.',
      wrong: 'I go',
      corrected: 'Yesterday I went to the supermarket.',
      natural: 'I went grocery shopping yesterday.',
      category: 'tense',
      kind: 'grammar',
      dismissed: false,
    });
    const accepted = events.find((e) => e.event === 'accepted');
    expect(sent.data.messageId).toBe(
      accepted?.event === 'accepted' ? accepted.data.learnerMessage.id : '',
    );
  });

  it('keeps the card on the learner message when the session is read again', async () => {
    const id = await startSession();
    await say(id, 'Yesterday I go to the supermarket.');
    await say(id, 'I like music.');
    const session = SessionDetail.parse((await detail(id).expect(200)).body);
    const learner = session.messages.filter((m) => m.author === 'learner');
    expect(learner).toHaveLength(2);
    expect(learner[0]?.corrections).toHaveLength(1);
    expect(learner[0]?.corrections[0]).toMatchObject({
      said: 'Yesterday I go to the supermarket.',
      messageId: learner[0]?.id,
    });
    expect(learner[1]?.corrections).toEqual([]);
    expect(
      session.messages
        .filter((m) => m.author === 'partner')
        .every((m) => m.corrections.length === 0),
    ).toBe(true);
  });

  it('sends no corrections event for a correct message', async () => {
    const id = await startSession();
    const events = await say(id, 'I like music.');
    expect(names(events)).not.toContain('corrections');
    expect(names(events).at(-1)).toBe('done');
  });

  it('hides a first small mistake, saves it, and shows the card when it comes again', async () => {
    const id = await startSession();
    const first = await say(id, "She don't like coffee.");
    expect(names(first)).not.toContain('corrections');
    expect(
      t.store.mistakes.filter((m) => m.sessionId === id).map((m) => [m.category, m.cardShown]),
    ).toEqual([['subject_verb_agreement', false]]);
    const second = await say(id, "She don't like coffee.");
    expect(names(second)).toContain('corrections');
  });

  it('sends the cards before done when the reply is spoken', async () => {
    const id = await startSession();
    const order = names(await say(id, 'Yesterday I go to the supermarket.', true));
    expect(order).toContain('audio');
    expectCardsInTurn(order);
  });

  // T066, T067: a message is stored before its reply, so its mistakes count whatever the reply does.
  describe('a reply that is long, stopped or failed', () => {
    /** The fake analysis of a known sentence, for any message, `delayMs` later. */
    function analysisTakes(delayMs: number): void {
      const analyser = t.app.get(MistakeAnalyser);
      const analyse = analyser.analyse.bind(analyser);
      jest.spyOn(analyser, 'analyse').mockImplementation(async () => {
        await sleep(delayMs);
        return analyse('Yesterday I go to the supermarket.', 'B1');
      });
    }

    async function storedCards(sessionId: string): Promise<string[]> {
      const session = SessionDetail.parse((await detail(sessionId).expect(200)).body);
      return session.messages.flatMap((m) => m.corrections.map((c) => c.wrong));
    }

    afterEach(() => jest.restoreAllMocks());

    it('shows the card while the partner is still writing (SC-003)', async () => {
      analysisTakes(0);
      const id = await startSession();
      const res = await postTurn(baseUrl, userId, id, { text: 'a long story', voice: false });
      const reader = (res.body as ReadableStream<Uint8Array>).getReader();
      let received = '';
      while (!received.includes('event: corrections')) {
        const { value, done } = await reader.read();
        if (done) break;
        received += Buffer.from(value).toString();
      }
      await reader.cancel();
      expect(received).toContain('event: corrections');
      expect(received).not.toContain('event: done');
    });

    it('saves the mistakes of a stopped turn and leaves the session free for the next', async () => {
      analysisTakes(300);
      const id = await startSession();
      const stop = new AbortController();
      const body = { text: 'a long story', voice: false };
      const res = await postTurn(baseUrl, userId, id, body, stop.signal);
      await (res.body as ReadableStream<Uint8Array>).getReader().read();
      stop.abort();
      await sleep(50);
      expect(await storedCards(id)).toEqual([]); // the analysis is still running …
      expect(names(await say(id, 'ok, go on')).at(-1)).toBe('done'); // … and holds nothing
      expect(await storedCards(id)).toEqual(['I go', 'I go']);
    });

    it('saves the mistakes when the reply fails before its first word', async () => {
      analysisTakes(50);
      const id = await startSession();
      expect(names(await say(id, `hi ${FAKE_TRIGGERS.UNAVAILABLE}`))).toEqual([
        'accepted',
        'error',
      ]);
      await sleep(150);
      expect(await storedCards(id)).toEqual(['I go']);
    });
  });

  it('ends the turn normally, with no card, when the analysis fails', async () => {
    const id = await startSession();
    for (const text of ['trigger:generation_fail', 'trigger:invalid_shape']) {
      const events = await say(id, text);
      expect(names(events)).not.toContain('corrections');
      expect(names(events)).not.toContain('error');
      expect(names(events).at(-1)).toBe('done');
    }
  });

  it('does not let another learner read the session or its cards', async () => {
    const id = await startSession();
    await say(id, 'Yesterday I go to the supermarket.');
    await detail(id, randomUUID()).expect(404);
  });

  it('keeps no message text in the logs (FR-028)', async () => {
    const id = await startSession();
    await say(id, 'Yesterday I go to the supermarket.');
    const logs = t.logLines.join('\n');
    expect(logs).not.toContain('supermarket');
    expect(logs).not.toContain('grocery');
  });

  /** The scripted conversation of SC-002: ten mistaken messages and how many mistakes each has. */
  const TEN_MISTAKEN: [string, number][] = [
    ['Yesterday I go to the supermarket.', 1],
    ["She don't like coffee.", 1],
    ['I am very interesting in music.', 1],
    ['Yesterday I go to the shop and buy a apple.', 2],
    ["She don't like coffee.", 1],
    ['Yesterday I go to school and I see he friend with a apple.', 4],
    ['I am very interesting in music.', 1],
    ['Yesterday I go to the supermarket.', 1],
    ["She don't like coffee.", 1],
    ['Yesterday I go to the shop and buy a apple.', 2],
  ];
  const ALL_MISTAKES = 15;

  it('shows at most one card per message in Balanced over ten mistaken messages (SC-002)', async () => {
    const id = await startSession();
    let cards = 0;
    for (const [text] of TEN_MISTAKEN) {
      const sent = (await say(id, text)).find((e) => e.event === 'corrections');
      const count = sent?.event === 'corrections' ? sent.data.cards.length : 0;
      expect(count).toBeLessThanOrEqual(1);
      cards += count;
    }
    expect(cards).toBeGreaterThan(0);
    // Every mistake is kept, shown or not.
    expect(t.store.mistakes.filter((m) => m.sessionId === id)).toHaveLength(ALL_MISTAKES);
  });

  it('Fluency First: ten mistaken turns, no card, every mistake saved (US3, SC-002)', async () => {
    t.learners.correctionMode = 'fluency_first';
    const id = await startSession();
    for (const [text] of TEN_MISTAKEN) {
      const events = await say(id, text);
      expect(names(events)).not.toContain('corrections');
      expect(names(events)).not.toContain('error');
      expect(names(events).at(-1)).toBe('done');
    }
    const saved = t.store.mistakes.filter((m) => m.sessionId === id);
    expect(saved).toHaveLength(ALL_MISTAKES);
    expect(saved.every((m) => !m.cardShown && m.mode === 'fluency_first')).toBe(true);
    expect(saved.slice(0, 5).map((m) => m.category)).toEqual([
      'tense',
      'subject_verb_agreement',
      'word_choice',
      'tense',
      'article',
    ]);
    // Nothing shows on the stored messages either, so a reload has no card.
    const session = SessionDetail.parse((await detail(id).expect(200)).body);
    expect(session.messages.every((m) => m.corrections.length === 0)).toBe(true);
  });

  it('switching the mode between two turns changes what the next turn shows (FR-004)', async () => {
    const id = await startSession();
    t.learners.correctionMode = 'fluency_first';
    expect(names(await say(id, 'Yesterday I go to the supermarket.'))).not.toContain('corrections');
    t.learners.correctionMode = 'balanced';
    expect(names(await say(id, 'Yesterday I go to the supermarket.'))).toContain('corrections');
    const modes = t.store.mistakes.filter((m) => m.sessionId === id).map((m) => m.mode);
    expect(modes).toEqual(['fluency_first', 'balanced']);
  });
  // T045 (feature 012, US4): Accuracy First shows every mistake, at most three, in sentence order.
  describe('Accuracy First', () => {
    const cardsOf = (events: TurnStreamEvent[]) => {
      const sent = events.find((e) => e.event === 'corrections');
      return sent?.event === 'corrections' ? sent.data : undefined;
    };

    beforeEach(() => {
      t.learners.correctionMode = 'accuracy_first';
    });

    it('shows a card for a small mistake that Balanced would hide', async () => {
      const id = await startSession();
      const sent = cardsOf(await say(id, "She don't like coffee."));
      expect(sent?.cards.map((c) => c.wrong)).toEqual(["don't"]);
      expect(sent?.hiddenCount).toBe(0);
    });

    it('shows two cards in the order of the sentence, before done', async () => {
      const id = await startSession();
      const events = await say(id, 'Yesterday I go to the shop and buy a apple.');
      const sent = cardsOf(events);
      expect(sent?.cards.map((c) => c.wrong)).toEqual(['I go', 'a apple']);
      expect(sent?.hiddenCount).toBe(0);
      expectCardsInTurn(names(events));
    });

    it('shows three of four mistakes, says one more was saved, and saves all four', async () => {
      const id = await startSession();
      const sent = cardsOf(
        await say(id, 'Yesterday I go to school and I see he friend with a apple.'),
      );
      expect(sent?.cards.map((c) => c.wrong)).toEqual(['I go', 'i see', 'he friend']);
      expect(sent?.hiddenCount).toBe(1);
      const saved = t.store.mistakes.filter((m) => m.sessionId === id);
      expect(saved.map((m) => [m.wrong, m.cardShown])).toEqual([
        ['I go', true],
        ['i see', true],
        ['he friend', true],
        ['a apple', false],
      ]);
      expect(saved.every((m) => m.mode === 'accuracy_first')).toBe(true);
      const session = SessionDetail.parse((await detail(id).expect(200)).body);
      const learner = session.messages.find((m) => m.author === 'learner');
      expect(learner?.corrections.map((c) => c.wrong)).toEqual(['I go', 'i see', 'he friend']);
    });

    it('shows a card for every mistake of ten mistaken messages, at most three each (SC-002)', async () => {
      const id = await startSession();
      for (const [text, mistakes] of TEN_MISTAKEN) {
        const sent = cardsOf(await say(id, text));
        expect(sent?.cards).toHaveLength(Math.min(mistakes, 3));
        expect(sent?.hiddenCount).toBe(Math.max(mistakes - 3, 0));
      }
      expect(t.store.mistakes.filter((m) => m.sessionId === id)).toHaveLength(ALL_MISTAKES);
    });

    it('shows no card for a message without mistakes', async () => {
      const id = await startSession();
      expect(names(await say(id, 'I like music.'))).not.toContain('corrections');
    });
  });
});
