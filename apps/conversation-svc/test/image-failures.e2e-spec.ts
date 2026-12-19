import { SessionDetail, TurnStreamEvent, USER_ID_HEADER } from '@echo-lingo/contracts';
import request from 'supertest';

import { fakeCandidate } from '../src/images/fake-image.finder';
import type { ImageFindOutcome } from '../src/images/image-finder';

import { parseSse, postTurn } from './support/sse';
import { VideoTurns } from './support/video-turns';

// T064 (feature 007, US5, FR-009): failed, empty and partly missing `show_image` calls, an
// Image talk opener without a photo, and stopped replies that did or did not emit `images`.

const SERVICE_LEAK = /\b(?:unsplash|pexels|media-svc|quota|429|503)\b/i;

describe('image failures (T064)', () => {
  const v = new VideoTurns();
  beforeAll(() => v.start());
  afterAll(() => v.stop());
  beforeEach(() => {
    v.requests.length = 0;
    v.t.images.calls.length = 0;
    v.t.images.reported.length = 0;
    v.t.images.fetched.length = 0;
    v.t.images.outcome = undefined;
    v.t.images.failure = undefined;
    v.t.images.hang = false;
    v.t.images.contentOutcome = {
      status: 'ok',
      mime: 'image/png',
      data: Uint8Array.from([1, 2, 3]),
    };
  });

  const cases: Array<[string, ImageFindOutcome, string]> = [
    ['none', { status: 'none' }, "couldn't find a good photo"],
    ['unavailable', { status: 'unavailable' }, "can't show pictures right now"],
    ['limit', { status: 'limit' }, "can't show pictures right now"],
  ];

  it.each(cases)(
    'ends calmly with partner words when show_image answers %s, then continues',
    async (_label, outcome, expectedWords) => {
      const sessionId = await v.session();
      v.t.images.outcome = outcome;

      const result = await v.turn(sessionId, 'I want to visit Da Nang.');
      expect(result.names).not.toContain('images');
      expect(result.done.images).toEqual([]);
      expect(result.done.state).toBe('complete');
      expect(result.text).toContain(expectedWords);
      expect(result.text).not.toMatch(SERVICE_LEAK);

      v.t.images.outcome = undefined;
      const next = await v.turn(sessionId, 'Okay, tell me about Hanoi instead.');
      expect(next.done.state).toBe('complete');
    },
  );

  it('omits missing subjects from images, passes missing to the model, and continues', async () => {
    const sessionId = await v.session();
    v.t.images.outcome = ({ subject }) =>
      subject === 'Louvre'
        ? { status: 'none' }
        : { status: 'ok', images: [fakeCandidate(subject, 1)] };

    const result = await v.turn(sessionId, "Let's talk about famous places in Paris.");
    const imageEvent = result.events.find((e) => e.event === 'images');
    const cards = imageEvent?.event === 'images' ? imageEvent.data.cards : [];

    expect(cards.map((c) => (c.kind === 'stock' ? c.subject : null))).toEqual([
      'Eiffel Tower',
      'Arc de Triomphe',
    ]);
    expect(result.done.images.map((c) => (c.kind === 'stock' ? c.subject : null))).toEqual([
      'Eiffel Tower',
      'Arc de Triomphe',
    ]);
    expect(result.done.state).toBe('complete');
    expect(result.text).not.toMatch(SERVICE_LEAK);

    const secondReply = v.requests.filter((r) => r.purpose === 'reply')[1];
    expect(secondReply?.toolResult?.result['missing']).toEqual(['"Louvre"']);

    v.t.images.outcome = undefined;
    const next = await v.turn(sessionId, 'I choose the Eiffel Tower.');
    expect(next.done.state).toBe('complete');
  });

  it.each([
    ['search returns none', () => (v.t.images.outcome = { status: 'none' })],
    ['search is unavailable', () => (v.t.images.outcome = { status: 'unavailable' })],
    ['content fetch is gone', () => (v.t.images.contentOutcome = { status: 'gone' })],
    ['content fetch is unavailable', () => (v.t.images.contentOutcome = { status: 'unavailable' })],
  ])(
    'Image talk opener with no photo (%s) invites another picture or own photo',
    async (_label, setup) => {
      setup();
      const opened = await v.open({ mode: 'image', theme: 'travel' });
      const [opener] = opened.messages;

      expect(opened.openerError).toBeUndefined();
      expect(opener?.images).toEqual([]);
      expect(opener?.imageStep).toBe(1);
      expect(opener?.content).toContain('another picture');
      expect(opener?.content).toContain('photo of your own');
      expect(opener?.content).not.toMatch(SERVICE_LEAK);
    },
  );

  it('keeps the emitted images event when stopped after emitting, and emits none when aborted first', async () => {
    const afterEmitSession = await v.session();
    const res = await postTurn(v.baseUrl, v.userId, afterEmitSession, {
      text: 'I want to visit Da Nang. trigger:fail_after_text',
    });
    const events = parseSse(await res.text()).map((e) => TurnStreamEvent.parse(e));
    const done = events.find((e) => e.event === 'done');
    expect(events.some((e) => e.event === 'images')).toBe(true);
    expect(done?.event === 'done' ? done.data.message.state : '').toBe('stopped');

    const beforeEmitSession = await v.session();
    v.t.images.hang = true;
    const controller = new AbortController();
    const pending = postTurn(
      v.baseUrl,
      v.userId,
      beforeEmitSession,
      { text: 'I want to visit Da Nang.' },
      controller.signal,
    ).catch(() => null);
    await new Promise((resolve) => setTimeout(resolve, 60));
    controller.abort();
    await pending;

    const detailRes = await request(v.t.app.getHttpServer())
      .get(`/sessions/${beforeEmitSession}`)
      .set(USER_ID_HEADER, v.userId)
      .expect(200);
    const detail = SessionDetail.parse(detailRes.body);
    expect(detail.messages.flatMap((m) => m.images)).toEqual([]);
  });
});
