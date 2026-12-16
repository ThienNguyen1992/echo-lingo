/**
 * T039 (feature 006, FR-019): when a card may report "the learner watched it", and the guard that
 * makes the report go out once. No imports, so `node --test` loads it directly.
 */

export interface WatchState {
  /** The learner pressed "Phát" on this card in this page. */
  played: boolean;
  /** The server already asked its question for this card (stored with the card). */
  followedUp: boolean;
  /** The stored message the card belongs to; absent while the reply is still being written. */
  messageId?: string;
}

/** Only a card that was played, has a stored message and had no question yet may report a watch. */
export function mayReportWatch({ played, followedUp, messageId }: WatchState): boolean {
  return played && !followedUp && Boolean(messageId);
}

/**
 * One report per card: the end of the player and "Đã xem xong" both call it, and only the first
 * call sends. Returns whether this call sent.
 */
export function createWatchOnce(send: () => void): () => boolean {
  let sent = false;
  return () => {
    if (sent) return false;
    sent = true;
    send();
    return true;
  };
}
