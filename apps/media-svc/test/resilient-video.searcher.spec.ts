import { ResilientVideoSearcher } from '../src/videos/resilient-video.searcher';
import {
  VideoLimitReached,
  VideoQuotaExhausted,
  VideoSearcher,
  VideoUnavailable,
} from '../src/videos/video-searcher';
import type { VideoSearchContext, VideoSearchOutcome } from '../src/videos/video-searcher';

// T011 (feature 006, FR-012): a deadline and a breaker around the search.
const CONTEXT = { userId: '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11' };

class Scripted extends VideoSearcher {
  calls = 0;
  constructor(
    private readonly behaviour: (context: VideoSearchContext) => Promise<VideoSearchOutcome>,
  ) {
    super();
  }
  search(_topic: string, context: VideoSearchContext): Promise<VideoSearchOutcome> {
    this.calls += 1;
    return this.behaviour(context);
  }
}

const OK: VideoSearchOutcome = { candidates: [], source: 'api' };

describe('ResilientVideoSearcher', () => {
  it('passes a good answer through', async () => {
    const searcher = new ResilientVideoSearcher(new Scripted(async () => OK), { timeoutMs: 1000 });
    await expect(searcher.search('pho', CONTEXT)).resolves.toBe(OK);
  });

  it('gives up after the deadline with VideoUnavailable and stops the call inside', async () => {
    let seen: AbortSignal | undefined;
    const slow = new Scripted(
      (context) =>
        new Promise<VideoSearchOutcome>(() => {
          seen = context.signal;
        }),
    );
    const searcher = new ResilientVideoSearcher(slow, { timeoutMs: 30 });
    await expect(searcher.search('pho', CONTEXT)).rejects.toBeInstanceOf(VideoUnavailable);
    expect(seen?.aborted).toBe(true);
  });

  it('turns any other failure into VideoUnavailable', async () => {
    const broken = new Scripted(async () => {
      throw new Error('boom');
    });
    await expect(
      new ResilientVideoSearcher(broken, { timeoutMs: 1000 }).search('pho', CONTEXT),
    ).rejects.toBeInstanceOf(VideoUnavailable);
  });

  it('passes the allowance answers through unchanged and never counts them against the breaker', async () => {
    let quota = true;
    const inner = new Scripted(async () => {
      throw quota ? new VideoQuotaExhausted() : new VideoLimitReached(60);
    });
    const searcher = new ResilientVideoSearcher(inner, {
      timeoutMs: 1000,
      volumeThreshold: 2,
      resetTimeoutMs: 60_000,
    });
    for (let i = 0; i < 6; i += 1) {
      quota = i % 2 === 0;
      await expect(searcher.search('pho', CONTEXT)).rejects.toBeInstanceOf(
        quota ? VideoQuotaExhausted : VideoLimitReached,
      );
    }
    expect(inner.calls).toBe(6);
  });

  it('opens after repeated failures and then answers at once without calling the service', async () => {
    const inner = new Scripted(async () => {
      throw new VideoUnavailable();
    });
    const searcher = new ResilientVideoSearcher(inner, {
      timeoutMs: 1000,
      volumeThreshold: 2,
      resetTimeoutMs: 60_000,
    });
    for (let i = 0; i < 4; i += 1) {
      await expect(searcher.search('pho', CONTEXT)).rejects.toBeInstanceOf(VideoUnavailable);
    }
    expect(inner.calls).toBeLessThan(4);
    const before = inner.calls;
    await expect(searcher.search('pho', CONTEXT)).rejects.toBeInstanceOf(VideoUnavailable);
    expect(inner.calls).toBe(before);
  });
});
