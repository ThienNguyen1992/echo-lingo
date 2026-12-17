import { SessionDetail, TurnStreamEvent, USER_ID_HEADER } from '@echo-lingo/contracts';
import request from 'supertest';

import { MessageImageRepository } from '../src/persistence/message-image.repository';

import { parseSse, postTurn } from './support/sse';
import { VideoTurns } from './support/video-turns';

// T025 (feature 007, US1): a place gets pictures, ordinary talk gets none, and what the page gets
// is what is stored. Scripted fake model, fake media-svc, in-memory repositories.

describe('pictures in a conversation turn', () => {
  const v = new VideoTurns();
  beforeAll(() => v.start());
  afterAll(() => v.stop());
  beforeEach(() => {
    v.requests.length = 0;
    v.t.images.calls.length = 0;
    v.t.images.reported.length = 0;
    v.t.images.fetched.length = 0;
  });

  it('shows one photo for a place: the event comes before the line about it and before done', async () => {
    const sessionId = await v.session();
    const result = await v.turn(sessionId, 'I want to visit Da Nang.');
    const imagesAt = result.names.indexOf('images');
    expect(imagesAt).toBeGreaterThan(-1);
    expect(result.names.filter((name) => name === 'images')).toHaveLength(1);
    expect(imagesAt).toBeLessThan(result.names.lastIndexOf('delta'));
    expect(imagesAt).toBeLessThan(result.names.indexOf('done'));

    const event = result.events.find((e) => e.event === 'images');
    const cards = event?.event === 'images' ? event.data.cards : [];
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({
      kind: 'stock',
      provider: 'unsplash',
      subject: 'My Khe beach',
      kept: true,
    });
    expect(JSON.stringify(cards)).not.toContain('api.unsplash.com');
    expect(result.done.images).toEqual(cards);
    expect(v.t.images.reported).toHaveLength(1);
  });

  it('keeps the card with the message after a reload', async () => {
    const sessionId = await v.session();
    const result = await v.turn(sessionId, 'I want to visit Da Nang.');
    const res = await request(v.t.app.getHttpServer())
      .get(`/sessions/${sessionId}`)
      .set(USER_ID_HEADER, v.userId)
      .expect(200);
    const detail = SessionDetail.parse(res.body);
    const partner = detail.messages.find((m) => m.id === result.done.id);
    expect(partner?.images).toEqual(result.done.images);
    expect(JSON.stringify(res.body)).not.toContain('reportUrl');
  });

  it('gives the model the photo it just found, so its line is about what is in it (R5)', async () => {
    const sessionId = await v.session();
    const result = await v.turn(sessionId, 'I want to visit Da Nang.');
    const replies = v.requests.filter((r) => r.purpose === 'reply');
    expect(replies).toHaveLength(2);
    expect(replies[0]?.pictures).toBeUndefined();
    expect(replies[1]?.pictures).toHaveLength(1);
    expect(replies[1]?.pictures?.[0]?.label).toContain('My Khe beach');
    expect(result.text).toContain('I can see waves on a sandy beach');
    expect(v.t.images.fetched).toHaveLength(1);
  });

  it('shows the current picture to the model in the next turn, without fetching it again', async () => {
    const sessionId = await v.session();
    await v.turn(sessionId, 'I want to visit Da Nang.');
    v.requests.length = 0;
    v.t.images.fetched.length = 0;
    const next = await v.turn(sessionId, 'What is in the picture? trigger:look');
    const reply = v.requests.find((r) => r.purpose === 'reply');
    expect(reply?.pictures).toHaveLength(1);
    expect(next.text).toContain('I can see waves on a sandy beach');
    expect(v.t.images.fetched).toEqual([]);
    expect(reply?.systemInstruction).toContain(
      'Pictures in front of the learner now: "My Khe beach"',
    );
  });

  it('tells the model it cannot see the picture when its bytes cannot be had, and still shows it', async () => {
    v.t.images.contentOutcome = { status: 'unavailable' };
    try {
      const sessionId = await v.session();
      const result = await v.turn(sessionId, 'I want to visit Da Nang.');
      expect(result.done.images).toHaveLength(1);
      const second = v.requests.filter((r) => r.purpose === 'reply')[1];
      expect(second?.pictures).toBeUndefined();
      expect(second?.toolResult?.result['cannot_see']).toEqual(
        expect.stringContaining('cannot see'),
      );
      expect(result.text).not.toContain('I can see');
    } finally {
      v.t.images.contentOutcome = {
        status: 'ok',
        mime: 'image/png',
        data: new Uint8Array([137, 80, 78, 71]),
      };
    }
  });

  it('shows no picture for ordinary talk, and searches nothing', async () => {
    const sessionId = await v.session();
    const result = await v.turn(sessionId, "I'm tired today.");
    expect(result.names).not.toContain('images');
    expect(result.done.images).toEqual([]);
    expect(v.t.images.calls).toEqual([]);
  });

  it('shows three photos for several famous places', async () => {
    const sessionId = await v.session();
    const result = await v.turn(sessionId, "Let's talk about famous places in Paris.");
    expect(v.t.images.calls.map((c) => c.subject)).toEqual([
      'Eiffel Tower',
      'Louvre',
      'Arc de Triomphe',
    ]);
    expect(result.done.images.map((card) => card.kind)).toEqual(['stock', 'stock', 'stock']);
    expect(result.text).toContain('Which of these would you like to visit first? Why?');
  });

  it('keeps pictures rare: a second place right after is refused unless the learner asks (FR-003)', async () => {
    const sessionId = await v.session();
    await v.turn(sessionId, 'I want to visit Da Nang.');
    const soon = await v.turn(sessionId, 'I also like the Eiffel Tower.');
    expect(soon.names).not.toContain('images');
    expect(soon.text).toContain("Let's keep talking about it");
    const asked = await v.turn(sessionId, 'Can you show me a picture of the Eiffel Tower?');
    expect(asked.done.images).toHaveLength(1);
  });

  it('says so calmly when nothing is found, with no card', async () => {
    const sessionId = await v.session();
    v.t.images.outcome = { status: 'none' };
    const result = await v.turn(sessionId, 'nothing-found please');
    v.t.images.outcome = undefined;
    expect(result.names).not.toContain('images');
    expect(result.text).toContain("couldn't find a good photo");
    expect(result.done.images).toEqual([]);
  });

  it('saves no card for a reply that was cut short, and the page keeps none after a reload', async () => {
    const sessionId = await v.session();
    const res = await postTurn(v.baseUrl, v.userId, sessionId, {
      text: 'I want to visit Da Nang. trigger:fail_after_text',
    });
    const events = parseSse(await res.text()).map((e) => TurnStreamEvent.parse(e));
    const done = events.find((e) => e.event === 'done');
    expect(events.some((e) => e.event === 'images')).toBe(true);
    expect(done?.event === 'done' ? done.data.message.state : '').toBe('stopped');
    expect(done?.event === 'done' ? done.data.message.images : null).toEqual([]);
    const seen = v.t.app.get(MessageImageRepository);
    expect(await seen.seenOfSession(sessionId)).toEqual([]);
  });

  it('behaves the same without speech (SC-009)', async () => {
    const sessionId = await v.session();
    const res = await postTurn(v.baseUrl, v.userId, sessionId, {
      text: 'I want to visit Da Nang.',
      voice: false,
    });
    const names = parseSse(await res.text()).map((e) => e.event);
    expect(names).toContain('images');
    expect(names).not.toContain('audio');
  });
});
