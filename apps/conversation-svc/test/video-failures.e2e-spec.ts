import type { FakeVideoFinder } from '../src/videos/fake-video.finder';
import type { VideoFindOutcome } from '../src/videos/video-finder';

import { VideoTurns } from './support/video-turns';

// T045 (feature 006, US4, FR-012, FR-013, FR-029): no result, an unavailable search, the learner's
// limit, a service that does not answer and a tool that throws each end in words; the turn
// completes, no card is saved, nothing failed is remembered, and the logs hold no learner text.

const WISH = 'I wonder what it looks like when people make pho.';
const TOPIC = 'how pho is made';

describe('a calm answer when there is no video', () => {
  const v = new VideoTurns();
  let defaultOutcome: FakeVideoFinder['outcome'];
  beforeAll(async () => {
    await v.start();
    defaultOutcome = v.t.videos.outcome;
  });
  afterAll(() => v.stop());
  beforeEach(() => {
    v.t.videos.outcome = defaultOutcome;
    v.t.videos.failure = undefined;
    v.t.videos.hang = false;
    v.t.videos.calls.length = 0;
  });

  /** An offer and the learner's "yes" with the search going wrong the way `fail` says. */
  async function agree(fail: () => void) {
    const sessionId = await v.session();
    await v.turn(sessionId, WISH);
    fail();
    return { sessionId, result: await v.turn(sessionId, 'Yes, please.') };
  }

  const cases: Array<[string, VideoFindOutcome, string]> = [
    ['nothing passed the rules', { status: 'none' }, "I couldn't find a good video"],
    ['the search is unavailable', { status: 'unavailable' }, "I can't show videos right now"],
    ['the learner reached the hourly limit', { status: 'limit' }, "I can't show videos right now"],
  ];

  it.each(cases)('says so in words when %s', async (_label, outcome, words) => {
    const { sessionId, result } = await agree(() => (v.t.videos.outcome = outcome));
    expect(result.names).not.toContain('videos');
    expect(result.text).toContain(words);
    expect(result.done.videos).toEqual([]);
    expect(result.done.state).toBe('complete');
    expect(v.t.store.videos.filter((c) => c.messageId === result.done.id)).toEqual([]);
    // The conversation goes on.
    const next = await v.turn(sessionId, 'Okay, I like cooking.');
    expect(next.done.state).toBe('complete');
  });

  it('says so in words when the tool throws', async () => {
    const { result } = await agree(() => (v.t.videos.failure = new Error('boom with a secret')));
    expect(result.names).not.toContain('videos');
    expect(result.text).toContain("I can't show videos right now");
    expect(result.done.state).toBe('complete');
  });

  it('goes on without the search when the service does not answer in time', async () => {
    const { result } = await agree(() => (v.t.videos.hang = true));
    expect(result.names).not.toContain('videos');
    expect(result.text).toContain("I can't show videos right now");
    expect(result.done.state).toBe('complete');
  }, 30_000);

  it('does not remember a failed search: the next agreement searches again (FR-013)', async () => {
    const { sessionId } = await agree(() => (v.t.videos.outcome = { status: 'unavailable' }));
    expect(v.t.videos.calls).toHaveLength(1);

    v.t.videos.outcome = defaultOutcome;
    await v.turn(sessionId, WISH);
    const again = await v.turn(sessionId, 'Yes, please.');
    expect(v.t.videos.calls).toHaveLength(2);
    expect(v.t.videos.calls[1]?.topic).toBe(TOPIC);
    expect(again.videoCards).toBe(1);
  });

  it('keeps the topic, the titles and the learner text out of the logs (FR-029)', async () => {
    v.t.logLines.length = 0;
    await agree(() => (v.t.videos.failure = new Error('boom')));
    const sessionId = await v.session();
    await v.turn(sessionId, WISH);
    await v.turn(sessionId, 'Yes, please.');
    const logs = v.t.logLines.join('\n').toLowerCase();
    for (const secret of [
      TOPIC,
      'pho',
      'a fake video about the topic',
      'fake channel',
      'yes, please',
    ]) {
      expect(logs).not.toContain(secret);
    }
  });
});
