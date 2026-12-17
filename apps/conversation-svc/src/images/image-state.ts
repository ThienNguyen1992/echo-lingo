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
}

/** How many of the latest partner messages count for the frequency rule (FR-003). */
export const FREQUENCY_WINDOW = 2;

/** A state with nothing in it (a turn that could not read the history). */
export const NO_IMAGE_STATE: ImageState = { shownRecently: false, current: [], lastSubject: null };

/**
 * Reads the picture state from the stored history, oldest first and without the learner message being
 * answered. `stockByMessage` holds the saved rows of each partner message; only stock rows count, and
 * a stopped or failed partner message counts for nothing (its cards were never saved, FR-006).
 * Nothing is kept anywhere else: what was shown is what is stored.
 */
export function buildImageState(
  messages: readonly ImageStateMessage[],
  stockByMessage: ReadonlyMap<string, readonly MessageImageRecord[]>,
): ImageState {
  const partner = messages.filter((m) => m.author === 'partner' && m.state === 'complete');
  const stockOf = (id: string) =>
    (stockByMessage.get(id) ?? [])
      .filter((row) => row.kind === 'stock')
      .sort((a, b) => a.position - b.position);
  const shownRecently = partner.slice(-FREQUENCY_WINDOW).some((m) => stockOf(m.id).length > 0);
  const newest = [...partner].reverse().find((m) => stockOf(m.id).length > 0);
  const current = newest ? stockOf(newest.id) : [];
  return { shownRecently, current, lastSubject: current[0]?.subject ?? null };
}
