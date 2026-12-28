import { VideoTurns } from './support/video-turns';

// T032 (feature 006, US2, FR-002, SC-002): ordinary sentences never offer or search a video, even
// when they contain "video", "watch" or "YouTube".

const ORDINARY = [
  'I like pho.',
  'My favourite food is sushi.',
  'I watched a video yesterday.',
  'I watch YouTube every night.',
  'YouTube is fun.',
  'I want to watch football with my father.',
  'Videos are better than books for me.',
  'My brother makes videos about cooking.',
  'I remember a pho shop near my school.',
  'Yesterday I went to the market with my mom.',
  'I think sushi is expensive.',
  'We had pho for lunch.',
  'I do not like watching the news.',
  'She works for a video game company.',
  'I saw a film about the sea last week.',
  'Cooking is my hobby.',
  'I usually wake up at seven.',
  'My teacher showed a video in class.',
  'I love travelling to the mountains.',
  'Thank you!',
];

describe('ordinary sentences never open a video', () => {
  const v = new VideoTurns();
  beforeAll(() => v.start());
  afterAll(() => v.stop());

  it('makes no offer, no card and no search for 20 ordinary messages (SC-002)', async () => {
    const sessionId = await v.session();
    for (const sentence of ORDINARY) {
      const result = await v.turn(sessionId, sentence);
      expect(result.names).not.toContain('videos');
      expect(result.done.videoOffer).toBeNull();
      expect(result.done.videos).toEqual([]);
    }
    expect(ORDINARY).toHaveLength(20);
    expect(v.t.videos.calls).toEqual([]);
  });

  it('declares the video tools (and the image tool) on every reply, so the choice is the model’s', async () => {
    const replies = v.requests.filter((r) => r.purpose === 'reply');
    expect(replies.length).toBeGreaterThanOrEqual(ORDINARY.length);
    for (const reply of replies) {
      expect(reply.tools?.map((tool) => tool.name)).toEqual([
        'offer_video',
        'suggest_youtube_video',
        'show_image',
        'save_for_review',
      ]);
    }
  });
});
