import { GenerationLimit } from '../src/topics/generation-limit';

import { InMemoryStore, InMemoryTopicGenerationRepository } from './support/in-memory-repositories';

// T048 (feature 005, US3, FR-023): sliding 24 h generation limit with a fixed clock.

describe('GenerationLimit', () => {
  it('allows up to limit in 24 h, then throws 429 TOPIC_LIMIT_REACHED with retryAfterSec', async () => {
    const store = new InMemoryStore();
    const repo = new InMemoryTopicGenerationRepository(store);
    let now = new Date('2026-12-12T08:00:00.000Z');
    const limiter = new GenerationLimit(repo, { TOPIC_GENERATIONS_PER_DAY: 3 }, () => now);

    // Attempt 1 at 08:00, attempt 2 at 08:10, attempt 3 at 08:20.
    await limiter.consume('u1');
    now = new Date('2026-12-12T08:10:00.000Z');
    await limiter.consume('u1');
    now = new Date('2026-12-12T08:20:00.000Z');
    await limiter.consume('u1');
    expect(store.topicGenerations).toHaveLength(3);

    // Attempt 4 at 09:00 is blocked; oldest attempt (08:00) leaves window in 23 hours = 82800 s.
    now = new Date('2026-12-12T09:00:00.000Z');
    const error = await limiter.consume('u1').catch((e: unknown) => e);
    expect(error).toMatchObject({
      status: 429,
      code: 'TOPIC_LIMIT_REACHED',
      details: { retryAfterSec: 23 * 3600 },
    });
    // Blocked 429 did not record a 4th attempt.
    expect(store.topicGenerations).toHaveLength(3);

    // Another learner has their own quota.
    await expect(limiter.consume('u2')).resolves.toBeUndefined();

    // At 08:00 the next day (exactly 24 h after attempt 1), attempt 1 has left the window.
    now = new Date('2026-12-13T08:00:00.000Z');
    await expect(limiter.consume('u1')).resolves.toBeUndefined();
  });

  it('never exceeds the limit when requests arrive in parallel (FR-023)', async () => {
    const store = new InMemoryStore();
    const repo = new InMemoryTopicGenerationRepository(store);
    const now = new Date('2026-12-12T08:00:00.000Z');
    const limiter = new GenerationLimit(repo, { TOPIC_GENERATIONS_PER_DAY: 3 }, () => now);

    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () => limiter.consume('u1')),
    );

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(7);
    expect(store.topicGenerations).toHaveLength(3);
  });
});
