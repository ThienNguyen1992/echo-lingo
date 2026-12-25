import { VIDEO_LIMITS } from '@echo-lingo/contracts';

/**
 * The key of a topic in the cache (feature 006, research R4, FR-014): Unicode NFC, lower case,
 * punctuation removed, white space collapsed to one space, at most 120 characters. "How Pho is
 * made!" and "how pho   is made" are the same topic. Letters and digits of any language stay.
 */
export function normaliseTopic(topic: string): string {
  const cleaned = topic
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
  return cleaned.slice(0, VIDEO_LIMITS.TOPIC_MAX).trim();
}
