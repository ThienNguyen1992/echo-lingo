/** The part of a stored message the video state reads. */
export interface VideoStateMessage {
  id: string;
  author: 'learner' | 'partner';
  state: string;
  videoOfferTopic: string | null;
}

/** What the partner needs to know about earlier offers (research R3). */
export interface VideoState {
  /** The topic the last partner message offered and the learner has not answered yet, else null. */
  pendingOffer: string | null;
  /** Topics offered recently whose answer was not a video (declined, unanswered or no result). */
  declined: string[];
}

/** How far back a declined offer still counts (FR-005). */
export const DECLINED_WINDOW = 8;

/**
 * Reads the offer state from the stored history, oldest first and without the learner message
 * being answered. Nothing is kept anywhere else: an offer lives and dies with its message.
 * `withCards` holds the ids of partner messages that came with video cards.
 *
 * - Pending (FR-004): the last message is a complete partner message with an offer. A stopped
 *   message is never an offer.
 * - Declined (FR-005): an offer among the last {@link DECLINED_WINDOW} messages whose next
 *   partner message has no cards.
 */
export function buildVideoState(
  messages: readonly VideoStateMessage[],
  withCards: ReadonlySet<string>,
): VideoState {
  const last = messages.at(-1);
  const pendingOffer = last && isOffer(last) ? last.videoOfferTopic : null;
  const recent = messages.slice(-DECLINED_WINDOW);
  const declined = new Set<string>();
  recent.forEach((message, index) => {
    if (!isOffer(message) || message.videoOfferTopic === null) return;
    const answer = recent.slice(index + 1).find((later) => later.author === 'partner');
    if (answer && !withCards.has(answer.id)) declined.add(message.videoOfferTopic);
  });
  return { pendingOffer, declined: [...declined] };
}

function isOffer(message: VideoStateMessage): boolean {
  return (
    message.author === 'partner' && message.state === 'complete' && message.videoOfferTopic !== null
  );
}

/** A state with nothing in it (a turn that could not read the history). */
export const NO_VIDEO_STATE: VideoState = { pendingOffer: null, declined: [] };
