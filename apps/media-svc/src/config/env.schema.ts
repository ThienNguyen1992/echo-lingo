import { env } from '@echo-lingo/nest-common';
import type { AppConfig } from '@echo-lingo/nest-common';
import { z } from 'zod';

/** media-svc settings (contracts/routing-and-logging.md), validated at startup (FR-010). */
export const mediaEnvSchema = z.object({
  /** Search cache and API quota counters. */
  REDIS_URL: env.url({ protocols: ['redis', 'rediss'] }),

  // Feature 006 (specs/006-youtube-suggestion/research.md R4, R5, R11).
  /** YouTube Data API key. Unset: the fake searcher answers and the log says so (never a real search). */
  YOUTUBE_API_KEY: env.string().optional(),
  /** How long the candidates of a topic are reused, in seconds, 60–604800 (default 24 hours, FR-014). */
  VIDEO_CACHE_TTL_SEC: env.int({ min: 60, max: 604_800, default: 86_400 }),
  /** Time allowed for one search at the video service, in ms, 1000–10000 (default 5 s, FR-012). */
  VIDEO_SEARCH_TIMEOUT_MS: env.int({ min: 1000, max: 10_000, default: 5000 }),
  /** Searches one learner may start in an hour; a cache hit does not count (FR-016). */
  VIDEO_SEARCHES_PER_LEARNER_PER_HOUR: env.int({ min: 1, max: 1000, default: 10 }),
  /** Units of the day after which no new search starts; the real limit is 10,000 (101 per search). */
  VIDEO_DAILY_UNIT_LIMIT: env.int({ min: 101, max: 10_000, default: 9000 }),
});

export type MediaConfig = AppConfig<typeof mediaEnvSchema>;
