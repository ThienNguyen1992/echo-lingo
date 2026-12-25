import type { ImageCandidate } from '@echo-lingo/contracts';

/** Who is asking and for how long they may wait. */
export interface ImageSearchContext {
  /** The learner the search is for (per-learner limit; never sent to a photo service). */
  userId: string;
  signal?: AbortSignal;
}

/** Where the candidates came from: the cache, or a real search just now. */
export type ImageSource = 'cache' | 'api';

export interface ImageSearchOutcome {
  /** Up to 10 photos in the service's order of relevance, already filtered for FR-008; empty = nothing passed. */
  candidates: ImageCandidate[];
  source: ImageSource;
}

/**
 * A role-specific port (constitution Principle III): find real, landscape, safe photos for a
 * subject. Implemented by the Unsplash and Pexels adapters and by fakes; decorated by the
 * allowance counters, the fallback, the cache and the resilience wrappers. The `subject` is the
 * only thing that leaves the system (FR-035).
 */
export abstract class ImageSearcher {
  abstract search(subject: string, context: ImageSearchContext): Promise<ImageSearchOutcome>;
}

/** A photo service said its allowance is used up (or ours for it is). */
export class ImageQuotaExhausted extends Error {
  constructor(message = 'the photo search allowance is used up') {
    super(message);
    this.name = 'ImageQuotaExhausted';
  }
}

/** A photo service could not answer: timeout, network failure, open breaker, bad answer. */
export class ImageUnavailable extends Error {
  constructor(message = 'the photo service is not available') {
    super(message);
    this.name = 'ImageUnavailable';
  }
}

/** The learner used their searches of this hour. */
export class ImageLimitReached extends Error {
  constructor(readonly retryAfterSec: number) {
    super('the learner reached the hourly photo search limit');
    this.name = 'ImageLimitReached';
  }
}

/** A photo that the service no longer has (a stored address that stopped working). */
export class ImageGone extends Error {
  constructor() {
    super('the photo is no longer available');
    this.name = 'ImageGone';
  }
}

/** An address that is not an https address on one of the two photo hosts. */
export class ImageUrlRejected extends Error {
  constructor(message = 'the address is not an allowed photo address') {
    super(message);
    this.name = 'ImageUrlRejected';
  }
}

/** The photo is bigger than the route will carry (research R5.3). */
export class ImageTooLarge extends ImageUnavailable {
  constructor() {
    super('the photo is too big to look at');
    this.name = 'ImageTooLarge';
  }
}
