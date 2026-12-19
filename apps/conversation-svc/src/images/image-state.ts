import type { MessageImageRecord } from '../persistence/records';

/** The part of a stored message the picture state reads. */
export interface ImageStateMessage {
  id: string;
  author: 'learner' | 'partner';
  state: string;
}

/** What the partner needs to know about the pictures already shown (research R1, R5). */
export interface ImageState {
  /** FR-003: a stock picture is in either of the last two partner messages. */
  shownRecently: boolean;
  /** The stock pictures of the newest partner message that has some, by position: what the model looks at. */
  current: MessageImageRecord[];
  /** The English subject of the newest stock picture (what "another picture" means), or null. */
  lastSubject: string | null;
  /** The learner's own photo when it is newer than every stock picture: what the model looks at (SD-15). */
  upload: { id: string } | null;
}

/** How many of the latest partner messages count for the frequency rule (FR-003). */
export const FREQUENCY_WINDOW = 2;

/** A state with nothing in it (a turn that could not read the history). */
export const NO_IMAGE_STATE: ImageState = {
  shownRecently: false,
  current: [],
  lastSubject: null,
  upload: null,
};

/**
 * Reads the picture state from the stored history, oldest first and without the learner message being
 * answered. `byMessage` holds the saved rows of each message; the stock rows of partner messages count, and
 * a stopped or failed partner message counts for nothing (its cards were never saved, FR-006).
 * Nothing is kept anywhere else: what was shown is what is stored.
 */
export function buildImageState(
  messages: readonly ImageStateMessage[],
  byMessage: ReadonlyMap<string, readonly MessageImageRecord[]>,
): ImageState {
  const partner = messages.filter((m) => m.author === 'partner' && m.state === 'complete');
  const stockOf = (id: string) =>
    (byMessage.get(id) ?? [])
      .filter((row) => row.kind === 'stock')
      .sort((a, b) => a.position - b.position);
  const shownRecently = partner.slice(-FREQUENCY_WINDOW).some((m) => stockOf(m.id).length > 0);
  const newest = [...partner].reverse().find((m) => stockOf(m.id).length > 0);
  const current = newest ? stockOf(newest.id) : [];
  return {
    shownRecently,
    current,
    lastSubject: current[0]?.subject ?? null,
    upload: newestUpload(messages, newest?.id ?? null, byMessage),
  };
}

/** The mark of the newest uploaded photo, when no stock picture came after it (the photo is "current"). */
function newestUpload(
  messages: readonly ImageStateMessage[],
  newestStockId: string | null,
  byMessage: ReadonlyMap<string, readonly MessageImageRecord[]>,
): { id: string } | null {
  const stockAt = messages.findIndex((m) => m.id === newestStockId);
  for (let index = messages.length - 1; index > stockAt; index -= 1) {
    const message = messages[index];
    // Only a learner message carries an own photo.
    const mine = message?.author === 'learner' && message.state === 'complete';
    const mark = mine ? byMessage.get(message.id)?.find((r) => r.kind === 'upload') : undefined;
    if (mark) return { id: mark.id };
  }
  return null;
}
