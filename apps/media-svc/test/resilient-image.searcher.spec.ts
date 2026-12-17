import { ImageQuotaExhausted, ImageSearcher, ImageUnavailable } from '../src/images/image-searcher';
import type { ImageSearchOutcome } from '../src/images/image-searcher';
import { ResilientImageSearcher } from '../src/images/resilient-image.searcher';

// T015 (feature 007, FR-009): a deadline and a breaker for each photo service.
const CONTEXT = { userId: '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11' };

class Scripted extends ImageSearcher {
  calls = 0;
  constructor(private readonly act: (signal?: AbortSignal) => Promise<ImageSearchOutcome>) {
    super();
  }
  search(_subject: string, context: { signal?: AbortSignal }): Promise<ImageSearchOutcome> {
    this.calls += 1;
    return this.act(context.signal);
  }
}
const OK: ImageSearchOutcome = { candidates: [], source: 'api' };

describe('ResilientImageSearcher', () => {
  it('returns the answer of the service', async () => {
    const searcher = new ResilientImageSearcher(new Scripted(async () => OK), { timeoutMs: 1000 });
    await expect(searcher.search('paris', CONTEXT)).resolves.toBe(OK);
  });

  it('turns a service that is too slow into "not available" and stops the call', async () => {
    let aborted = false;
    const slow = new Scripted(
      (signal) =>
        new Promise(() => {
          signal?.addEventListener('abort', () => (aborted = true));
        }),
    );
    await expect(
      new ResilientImageSearcher(slow, { timeoutMs: 20 }).search('paris', CONTEXT),
    ).rejects.toBeInstanceOf(ImageUnavailable);
    expect(aborted).toBe(true);
  });

  it('turns any other failure into "not available" and passes "no allowance" through', async () => {
    const broken = new Scripted(async () => {
      throw new TypeError('boom');
    });
    await expect(
      new ResilientImageSearcher(broken, { timeoutMs: 1000 }).search('x', CONTEXT),
    ).rejects.toBeInstanceOf(ImageUnavailable);
    const quota = new Scripted(async () => {
      throw new ImageQuotaExhausted();
    });
    await expect(
      new ResilientImageSearcher(quota, { timeoutMs: 1000 }).search('x', CONTEXT),
    ).rejects.toBeInstanceOf(ImageQuotaExhausted);
  });

  it('opens its breaker after repeated failures and then answers at once', async () => {
    const broken = new Scripted(async () => {
      throw new TypeError('boom');
    });
    const searcher = new ResilientImageSearcher(broken, {
      timeoutMs: 1000,
      volumeThreshold: 2,
      resetTimeoutMs: 60_000,
    });
    for (let i = 0; i < 3; i += 1) await searcher.search('x', CONTEXT).catch(() => undefined);
    const before = broken.calls;
    await expect(searcher.search('x', CONTEXT)).rejects.toBeInstanceOf(ImageUnavailable);
    expect(broken.calls).toBe(before);
  });

  it("does not let one service's open breaker stop another", async () => {
    const broken = new Scripted(async () => {
      throw new TypeError('boom');
    });
    const a = new ResilientImageSearcher(broken, { timeoutMs: 1000, volumeThreshold: 1 });
    for (let i = 0; i < 3; i += 1) await a.search('x', CONTEXT).catch(() => undefined);
    const b = new ResilientImageSearcher(new Scripted(async () => OK), { timeoutMs: 1000 });
    await expect(b.search('x', CONTEXT)).resolves.toBe(OK);
  });
});
