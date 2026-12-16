import { VideoTurns } from './support/video-turns';

// T033 (feature 006, US2, FR-004, FR-005): a refusal, or an unrelated message, ends an offer.

const WISH = 'I wonder what it looks like when people make pho.';
const DECLINED_LINE = 'Do not offer a video about these topics again yet: "how pho is made"';

describe('declining a video offer', () => {
  const v = new VideoTurns();
  beforeAll(() => v.start());
  afterAll(() => v.stop());
  beforeEach(() => {
    v.t.videos.calls.length = 0;
  });

  it.each(['No, thanks.', 'Not now.', 'I went to school today.'])(
    'makes no search and no card after the offer when the learner says "%s"',
    async (answer) => {
      const sessionId = await v.session();
      expect((await v.turn(sessionId, WISH)).done.videoOffer).toBe('how pho is made');
      const result = await v.turn(sessionId, answer);
      expect(result.names).not.toContain('videos');
      expect(result.done.videos).toEqual([]);
      expect(result.done.videoOffer).toBeNull();
      expect(v.t.videos.calls).toEqual([]);
    },
  );

  it('does not use an old offer for a later "yes" about something else', async () => {
    const sessionId = await v.session();
    await v.turn(sessionId, WISH);
    await v.turn(sessionId, 'No, thanks.');
    const result = await v.turn(sessionId, 'Yes, I like pho very much.');
    expect(result.names).not.toContain('videos');
    expect(v.t.videos.calls).toEqual([]);
    expect(v.lastInstruction()).not.toContain('Pending video offer');
  });

  it('keeps the declined topic in the state for the next three learner messages, then forgets it', async () => {
    const sessionId = await v.session();
    await v.turn(sessionId, WISH);
    expect(v.lastInstruction()).not.toContain('Do not offer a video about these topics');
    await v.turn(sessionId, 'No, thanks.');
    // The refusal turn itself still saw the offer as pending; the next three messages see it declined.
    for (const text of ['I am tired today.', 'The weather is hot.', 'I will cook dinner.']) {
      await v.turn(sessionId, text);
      expect(v.lastInstruction()).toContain(DECLINED_LINE);
      expect(v.lastInstruction()).not.toContain('Pending video offer');
    }
    await v.turn(sessionId, 'I will go to bed early.');
    expect(v.lastInstruction()).not.toContain(DECLINED_LINE);
  });

  it('shows the pending offer to the model on the turn right after it', async () => {
    const sessionId = await v.session();
    await v.turn(sessionId, WISH);
    await v.turn(sessionId, 'No, thanks.');
    const refusal = v.requests.findLast((r) => r.history.at(-1)?.text === 'No, thanks.');
    expect(refusal?.systemInstruction).toContain('Pending video offer: "how pho is made"');
  });
});
