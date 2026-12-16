import { VideoTurns } from './support/video-turns';

// T034 (feature 006, US2, FR-006): a wish with no subject gets a question; a Vietnamese wish gets
// an English offer.

describe('wishes without a topic, and in Vietnamese', () => {
  const v = new VideoTurns();
  beforeAll(() => v.start());
  afterAll(() => v.stop());

  it.each(['Show me a video.', 'Can you show me a video please?', 'Cho mình xem video.'])(
    'asks what the video should be about, with no offer, for "%s"',
    async (wish) => {
      const result = await v.turn(await v.session(), wish);
      expect(result.text).toContain('What would you like the video to be about?');
      expect(result.done.videoOffer).toBeNull();
      expect(result.names).not.toContain('videos');
      expect(v.t.videos.calls).toEqual([]);
    },
  );

  it('offers the video in English when the wish is only in Vietnamese', async () => {
    const result = await v.turn(await v.session(), 'Tôi muốn xem video về cách làm phở.');
    expect(result.text).toBe(
      'That sounds fun! Would you like to watch a short video about how pho is made?',
    );
    expect(result.done.videoOffer).toBe('how pho is made');
    expect(v.t.videos.calls).toEqual([]);
  });

  it('answers the topic of a later message by offering it, then agrees in Vietnamese', async () => {
    const sessionId = await v.session();
    await v.turn(sessionId, 'Show me a video.');
    const offer = await v.turn(sessionId, 'I want to see how sushi is made.');
    expect(offer.done.videoOffer).toBe('how sushi is made');
    const agreed = await v.turn(sessionId, 'Vâng, cho mình xem.');
    expect(agreed.videoCards).toBe(1);
    expect(v.t.videos.calls).toEqual([
      { topic: 'how sushi is made', level: 'B1', userId: v.userId },
    ]);
  });
});
