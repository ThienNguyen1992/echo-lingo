import type { ImageCandidate } from '@echo-lingo/contracts';

/** What asking media-svc for photos can come to. Never an exception: the tool turns each into words. */
export type ImageFindOutcome =
  /** 1–10 candidates, filtered, in the services' order of relevance. */
  | { status: 'ok'; images: ImageCandidate[] }
  /** It searched and nothing passed the rules (FR-008). */
  | { status: 'none' }
  /** Both services are down, slow, or out of allowance. */
  | { status: 'unavailable' }
  /** This learner asked for many pictures this hour. */
  | { status: 'limit' };

/** The bytes of a stock photo, for the model to look at. */
export type ImageContentOutcome =
  | { status: 'ok'; mime: 'image/jpeg' | 'image/png' | 'image/webp'; data: Uint8Array }
  /** The service no longer has the photo. */
  | { status: 'gone' }
  | { status: 'unavailable' };

/**
 * A role-specific port (constitution Principle III): find photos for a subject, fetch a stock
 * photo for the model, and tell Unsplash a photo was shown. conversation-svc never calls a photo
 * service itself; media-svc owns the search, the cache, the allowance and the only download of
 * what a saved address points to (feature 007). The subject is the only text that leaves in a search.
 */
export abstract class ImageFinder {
  abstract find(subject: string, userId: string, signal?: AbortSignal): Promise<ImageFindOutcome>;
  abstract content(url: string, signal?: AbortSignal): Promise<ImageContentOutcome>;
  /** Fire-and-forget: never throws, a failure is only counted in the log. */
  abstract report(reportUrl: string): Promise<void>;
}
