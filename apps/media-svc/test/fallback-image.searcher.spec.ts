import { FakeImageSearcher } from '../src/images/fake-image.searcher';
import { FallbackImageSearcher } from '../src/images/fallback-image.searcher';
import {
  ImageLimitReached,
  ImageQuotaExhausted,
  ImageSearcher,
  ImageUnavailable,
} from '../src/images/image-searcher';
import type { ImageSearchContext, ImageSearchOutcome } from '../src/images/image-searcher';

// T015 (feature 007, FR-007, FR-009): the second service answers when the first cannot.
const CONTEXT = { userId: '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11' };
const OPTIONS = { totalTimeoutMs: 5000 };

class Scripted extends ImageSearcher {
  calls = 0;
  constructor(private readonly act: (context: ImageSearchContext) => Promise<ImageSearchOutcome>) {
    super();
  }
  search(_subject: string, context: ImageSearchContext): Promise<ImageSearchOutcome> {
    this.calls += 1;
    return this.act(context);
  }
}
const fails = (error: Error) =>
  new Scripted(async () => {
    throw error;
  });
const empty = () => new Scripted(async () => ({ candidates: [], source: 'api' }));

describe('FallbackImageSearcher', () => {
  it('answers from the first service and does not ask the second', async () => {
    const first = new FakeImageSearcher({ provider: 'unsplash' });
    const second = new FakeImageSearcher({ provider: 'pexels' });
    const outcome = await new FallbackImageSearcher([first, second], OPTIONS).search(
      'paris',
      CONTEXT,
    );
    expect(outcome.candidates[0]?.provider).toBe('unsplash');
    expect(second.calls).toBe(0);
  });

  it.each([
    ['has no allowance', () => fails(new ImageQuotaExhausted())],
    ['is not available', () => fails(new ImageUnavailable())],
    ['finds nothing', () => empty()],
  ])('asks the second service when the first %s', async (_name, first) => {
    const second = new FakeImageSearcher({ provider: 'pexels' });
    const outcome = await new FallbackImageSearcher([first(), second], OPTIONS).search(
      'paris',
      CONTEXT,
    );
    expect(outcome.candidates.every((photo) => photo.provider === 'pexels')).toBe(true);
    expect(second.calls).toBe(1);
  });

  it('throws the last error when every service failed', async () => {
    const chain = new FallbackImageSearcher(
      [fails(new ImageQuotaExhausted()), fails(new ImageUnavailable('down'))],
      OPTIONS,
    );
    await expect(chain.search('paris', CONTEXT)).rejects.toBeInstanceOf(ImageUnavailable);
    const both = new FallbackImageSearcher(
      [fails(new ImageUnavailable()), fails(new ImageQuotaExhausted())],
      OPTIONS,
    );
    await expect(both.search('paris', CONTEXT)).rejects.toBeInstanceOf(ImageQuotaExhausted);
  });

  it('returns an empty list when a service answered and none had photos', async () => {
    const bothEmpty = new FallbackImageSearcher([empty(), empty()], OPTIONS);
    expect(await bothEmpty.search('x', CONTEXT)).toEqual({ candidates: [], source: 'api' });
    const oneFailed = new FallbackImageSearcher([fails(new ImageUnavailable()), empty()], OPTIONS);
    expect((await oneFailed.search('x', CONTEXT)).candidates).toEqual([]);
    const emptyThenFailed = new FallbackImageSearcher(
      [empty(), fails(new ImageUnavailable())],
      OPTIONS,
    );
    expect((await emptyThenFailed.search('x', CONTEXT)).candidates).toEqual([]);
  });

  it('lets the learner limit pass without asking another service', async () => {
    const second = new FakeImageSearcher();
    const chain = new FallbackImageSearcher([fails(new ImageLimitReached(60)), second], OPTIONS);
    await expect(chain.search('x', CONTEXT)).rejects.toBeInstanceOf(ImageLimitReached);
    expect(second.calls).toBe(0);
  });

  it('stops at the total time: a service that hangs leaves no time for the next', async () => {
    const hangs = new Scripted(
      (context) =>
        new Promise((_resolve, reject) => {
          context.signal?.addEventListener('abort', () =>
            reject(new ImageUnavailable('timed out')),
          );
        }),
    );
    const second = new FakeImageSearcher({ provider: 'pexels' });
    const chain = new FallbackImageSearcher([hangs, second], { totalTimeoutMs: 30 });
    await expect(chain.search('x', CONTEXT)).rejects.toBeInstanceOf(ImageUnavailable);
    expect(second.calls).toBe(0);
  });

  it('throws "no allowance" when there is no service at all', async () => {
    await expect(
      new FallbackImageSearcher([], OPTIONS).search('x', CONTEXT),
    ).rejects.toBeInstanceOf(ImageQuotaExhausted);
  });
});
