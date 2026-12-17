import { IMAGE_LIMITS } from '@echo-lingo/contracts';

import { normaliseTopic } from '../videos/normalise-topic';

/**
 * The key of a subject in the cache (feature 007, FR-030): the same rules as a video topic (NFC,
 * lower case, punctuation removed, white space collapsed) cut to 80 characters. "Da Nang!" and
 * "da  nang" are the same subject. A separate name so the two can change apart.
 */
export function normaliseSubject(subject: string): string {
  return normaliseTopic(subject).slice(0, IMAGE_LIMITS.SUBJECT_MAX).trim();
}
