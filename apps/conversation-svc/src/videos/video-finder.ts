import type { CefrLevel, VideoCandidate } from '@echo-lingo/contracts';

/** What asking media-svc for videos can come to. Never an exception: the tool turns each into words. */
export type VideoFindOutcome =
  /** 1–3 videos chosen for the level. */
  | { status: 'ok'; videos: VideoCandidate[] }
  /** It searched and nothing passed the rules (FR-012). */
  | { status: 'none' }
  /** The service is down, slow, or its day's allowance is used up. */
  | { status: 'unavailable' }
  /** This learner asked for many videos this hour. */
  | { status: 'limit' };

/**
 * A role-specific port (constitution Principle III): find videos for an agreed topic. conversation-svc
 * never calls YouTube itself; media-svc owns the search, the cache and the allowance (feature 006).
 * The topic is the only text that leaves in the request.
 */
export abstract class VideoFinder {
  abstract find(
    topic: string,
    level: CefrLevel,
    userId: string,
    signal?: AbortSignal,
  ): Promise<VideoFindOutcome>;
}
