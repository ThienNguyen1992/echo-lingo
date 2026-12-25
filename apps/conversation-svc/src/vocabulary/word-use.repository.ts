import type { WordUseRecord } from '../persistence/records';

/** One target word used for the first time, and the learner message that used it. */
export interface NewWordUse {
  word: string;
  messageId: string;
}

/**
 * Repository pattern for data-model.md target_word_uses. A word counts once per session: inserting
 * a word already used changes nothing (two tabs, retries).
 */
export abstract class WordUseRepository {
  /** Stores the uses not stored yet; returns the words that were new, in the given order. */
  abstract insertNew(sessionId: string, uses: NewWordUse[]): Promise<string[]>;
  /** Every use of the session, oldest first. */
  abstract listBySession(sessionId: string): Promise<WordUseRecord[]>;
  /** Number of used target words per session id (one query for a page of History, avoiding N+1). */
  abstract countBySessions(sessionIds: string[]): Promise<Map<string, number>>;
}
