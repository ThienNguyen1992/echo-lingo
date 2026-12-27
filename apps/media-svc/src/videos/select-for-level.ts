import { VIDEO_LIMITS } from '@echo-lingo/contracts';
import type { CefrLevel, VideoCandidate } from '@echo-lingo/contracts';

/** Longest length we prefer per level (FR-010): beginners get short videos. */
const PREFERRED_MAX_SEC: Record<CefrLevel, number> = {
  A1: 5 * 60,
  A2: 5 * 60,
  B1: 10 * 60,
  B2: 10 * 60,
  C1: 20 * 60,
  C2: 20 * 60,
};

/** A shorter clip has too little to follow and to talk about. */
const MIN_USEFUL_SEC = 60;

/**
 * Chooses up to three videos for a learner of `level` from the cached candidates (FR-007,
 * FR-010, FR-015). A video longer than 20 minutes never passes. Order: clips under a minute last,
 * videos within the level's preferred length first, then those with captions, then the relevance the
 * video service gave. A video above the preferred length is still used when nothing shorter
 * exists ("where the results allow"). The cache holds the candidates, not this choice, so one
 * entry serves every level.
 */
export function selectForLevel(candidates: VideoCandidate[], level: CefrLevel): VideoCandidate[] {
  const preferred = PREFERRED_MAX_SEC[level];
  return candidates
    .map((video, index) => ({ video, index }))
    .filter(
      ({ video }) => video.durationSec >= 1 && video.durationSec <= VIDEO_LIMITS.MAX_DURATION_SEC,
    )
    .sort(
      (a, b) =>
        Number(a.video.durationSec < MIN_USEFUL_SEC) -
          Number(b.video.durationSec < MIN_USEFUL_SEC) ||
        Number(a.video.durationSec > preferred) - Number(b.video.durationSec > preferred) ||
        Number(!a.video.hasCaptions) - Number(!b.video.hasCaptions) ||
        a.index - b.index,
    )
    .slice(0, VIDEO_LIMITS.MAX_CARDS)
    .map(({ video }) => video);
}
