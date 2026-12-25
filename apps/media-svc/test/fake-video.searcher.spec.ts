import { VideoCandidate } from '@echo-lingo/contracts';

import { FakeVideoSearcher } from '../src/videos/fake-video.searcher';
import { VideoQuotaExhausted, VideoUnavailable } from '../src/videos/video-searcher';

// T008 (feature 006): the fake answers like the real searcher and fails on demand.
const CONTEXT = { userId: '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11' };

describe('FakeVideoSearcher', () => {
  it('finds fixed videos that satisfy the shared schema', async () => {
    const fake = new FakeVideoSearcher();
    const outcome = await fake.search('how pho is made', CONTEXT);
    expect(outcome.source).toBe('api');
    expect(outcome.candidates.length).toBeGreaterThan(0);
    for (const candidate of outcome.candidates) {
      expect(VideoCandidate.safeParse(candidate).success).toBe(true);
    }
  });

  it('answers an unknown topic with one default video', async () => {
    const outcome = await new FakeVideoSearcher().search('volcanoes', CONTEXT);
    expect(outcome.candidates).toHaveLength(1);
    expect(outcome.candidates[0]?.title).toContain('volcanoes');
  });

  it('finds nothing for "nothing"', async () => {
    expect((await new FakeVideoSearcher().search('Nothing at all', CONTEXT)).candidates).toEqual(
      [],
    );
  });

  it('fails with the two scripted errors', async () => {
    const fake = new FakeVideoSearcher();
    await expect(fake.search('quota please', CONTEXT)).rejects.toBeInstanceOf(VideoQuotaExhausted);
    await expect(fake.search('unavailable please', CONTEXT)).rejects.toBeInstanceOf(
      VideoUnavailable,
    );
  });

  it('counts its calls and remembers the topics', async () => {
    const fake = new FakeVideoSearcher();
    await fake.search('pho', CONTEXT);
    await fake.search('sushi', CONTEXT);
    expect(fake.calls).toBe(2);
    expect(fake.topics).toEqual(['pho', 'sushi']);
  });
});
