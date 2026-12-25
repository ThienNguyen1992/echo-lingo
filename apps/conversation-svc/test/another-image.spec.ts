import { SessionDetail, USER_ID_HEADER } from '@echo-lingo/contracts';
import request from 'supertest';

import { VideoTurns } from './support/video-turns';

// T037 (feature 007, US3, FR-014, FR-015, FR-016): "another picture" gives a photo of the same
// subject the session has not seen; when none is left the partner says so; earlier pictures stay.

const ANOTHER = 'Could you show me another picture, please?';

describe('another picture of the same subject', () => {
  const v = new VideoTurns();
  beforeAll(() => v.start());
  afterAll(() => v.stop());
  beforeEach(() => {
    v.requests.length = 0;
    v.t.images.calls.length = 0;
    v.t.images.photosPerSubject = 4;
  });

  const photoIds = (cards: Array<{ url?: string }>) => cards.map((card) => card.url);

  it('gives three different photos of one subject for three requests', async () => {
    const sessionId = await v.session();
    const first = await v.turn(sessionId, 'I want to visit Da Nang.');
    const second = await v.turn(sessionId, ANOTHER);
    const third = await v.turn(sessionId, ANOTHER);
    const urls = [first, second, third].flatMap((turn) => photoIds(turn.done.images as never));
    expect(new Set(urls).size).toBe(3);
    // The same subject each time, and the learner's own request lifts the frequency rule.
    expect(v.t.images.calls.map((call) => call.subject)).toEqual([
      'My Khe beach',
      'My Khe beach',
      'My Khe beach',
    ]);
    expect(second.names).toContain('images');
    expect(third.names).toContain('images');
  });

  it('says there are no more when every photo was shown, and suggests something else', async () => {
    v.t.images.photosPerSubject = 2;
    const sessionId = await v.session();
    await v.turn(sessionId, 'I want to visit Da Nang.');
    await v.turn(sessionId, ANOTHER);
    const last = await v.turn(sessionId, ANOTHER);
    expect(last.names).not.toContain('images');
    expect(last.done.images).toEqual([]);
    const reply = v.requests.filter((r) => r.purpose === 'reply').at(-1);
    expect(reply?.toolResult?.result).toEqual({ status: 'exhausted' });
    expect(last.text).toContain("That's all the photos I have of this");
    expect(last.text).toContain('see something else');
  });

  it('keeps the earlier pictures saved under their own messages (FR-016)', async () => {
    const sessionId = await v.session();
    const first = await v.turn(sessionId, 'I want to visit Da Nang.');
    const second = await v.turn(sessionId, ANOTHER);
    const res = await request(v.t.app.getHttpServer())
      .get(`/sessions/${sessionId}`)
      .set(USER_ID_HEADER, v.userId)
      .expect(200);
    const detail = SessionDetail.parse(res.body);
    const withImages = detail.messages.filter((m) => m.images.length > 0);
    expect(withImages.map((m) => m.id)).toEqual([first.done.id, second.done.id]);
    expect(withImages[0]?.images).not.toEqual(withImages[1]?.images);
  });

  it('never repeats a photo across the three subjects of one reply, nor with an earlier one', async () => {
    const sessionId = await v.session();
    const paris = await v.turn(sessionId, "Let's talk about famous places in Paris.");
    const again = await v.turn(sessionId, 'Can you show me a picture of the Eiffel Tower?');
    const urls = [paris, again].flatMap((turn) => photoIds(turn.done.images as never));
    expect(new Set(urls).size).toBe(urls.length);
    expect(urls).toHaveLength(4);
  });

  it('tells the model which subject is in front of the learner, so "another" means that one', async () => {
    const sessionId = await v.session();
    await v.turn(sessionId, 'I want to visit Da Nang.');
    await v.turn(sessionId, ANOTHER);
    const reply = v.requests.filter((r) => r.purpose === 'reply').at(-2);
    expect(reply?.systemInstruction).toContain(
      'Pictures in front of the learner now: "My Khe beach"',
    );
    expect(reply?.systemInstruction).toContain('call `show_image` again with the same subject');
  });
});
