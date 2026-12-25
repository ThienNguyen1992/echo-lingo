import type { ImageCard, Message } from '@echo-lingo/contracts';

/** T040 (feature 007, FR-014): the words of the button that asks for another picture. */
export const ANOTHER_LABEL = 'Ảnh khác';

/**
 * What the button sends: a normal learner message, in English like the whole conversation, so the
 * learner sees what was asked and the partner treats it like the same request in words (research R1).
 */
export const ANOTHER_REQUEST = 'Could you show me another picture, please?';

/** The id of the newest partner message that has a stock picture, or null: the one that offers the button. */
export function latestPictureMessageId(messages: readonly Message[]): string | null {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.author === 'partner' && hasStockPicture(message.images)) return message.id;
  }
  return null;
}

function hasStockPicture(images: readonly ImageCard[] | undefined): boolean {
  return images?.some((card) => card.kind === 'stock') ?? false;
}

/** The button waits for the partner to finish: a reply being written, or an ended conversation, disables it. */
export function anotherDisabled(status: string, ended: boolean): boolean {
  return ended || status !== 'ready';
}
