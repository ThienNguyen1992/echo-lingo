import type { VideoCandidate } from '@echo-lingo/contracts';

/** Who is asking and for how long they may wait. */
export interface VideoSearchContext {
  /** The learner the search is for (per-learner limit; never sent to the video service). */
  userId: string;
  signal?: AbortSignal;
}

/** Where the candidates came from: the cache, or a real search just now. */
export type VideoSource = 'cache' | 'api';

export interface VideoSearchOutcome {
  /** Up to 10 videos in order of relevance, already filtered for FR-009; empty = nothing passed. */
  candidates: VideoCandidate[];
  source: VideoSource;
}

/**
 * A role-specific port (constitution Principle III): find English, embeddable, safe videos for
 * a topic. Implemented by the YouTube Data API adapter and by a fake; decorated by the budget,
 * the cache and the resilience wrappers. The `topic` is the only thing that leaves the system.
 */
export abstract class VideoSearcher {
  abstract search(topic: string, context: VideoSearchContext): Promise<VideoSearchOutcome>;
}

/** The video service said the day's free allowance is used up. */
export class VideoQuotaExhausted extends Error {
  constructor(message = 'the daily video search allowance is used up') {
    super(message);
    this.name = 'VideoQuotaExhausted';
  }
}

/** The video service could not answer: timeout, network failure, open breaker, bad answer. */
export class VideoUnavailable extends Error {
  constructor(message = 'the video service is not available') {
    super(message);
    this.name = 'VideoUnavailable';
  }
}

/** The learner used their searches of this hour. */
export class VideoLimitReached extends Error {
  constructor(readonly retryAfterSec: number) {
    super('the learner reached the hourly video search limit');
    this.name = 'VideoLimitReached';
  }
}

/** One search at YouTube costs these units (search.list 100 + videos.list 1). */
export const UNITS_PER_SEARCH = 101;
