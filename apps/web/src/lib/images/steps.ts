import type { ImageCard, ImageStep, Message } from '@echo-lingo/contracts';

/**
 * T052 (feature 007, US2, FR-017–FR-019): what the page shows of the steps of an Image talk. Pure, so
 * `node --test` loads it. The server decides the step and saves it on each partner message; the page only reads it.
 */

/** The three steps the learner works through, then the closing (research R8). */
export const STEP_LABELS: ReadonlyArray<{ step: ImageStep; label: string }> = [
  { step: 1, label: 'Mô tả' },
  { step: 2, label: 'Đoán' },
  { step: 3, label: 'Ý kiến' },
  { step: 4, label: 'Kết thúc' },
];

export const STEP_COPY = {
  /** The label of the step indicator for a screen reader. */
  indicator: 'Các bước nói về ảnh',
  /** "Bước 1/3: Mô tả" in the visible hint. */
  advance: 'Sang bước tiếp',
  /** What the button sends (a normal English learner message, like the other buttons). */
  advanceRequest: "Let's move on to the next question, please.",
  pinned: 'Ảnh đang nói',
} as const;

/** The step of the newest complete partner message that has one, or null (not an Image talk, or no step yet). */
export function currentStep(messages: readonly Message[]): ImageStep | null {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.author === 'partner' && message.state === 'complete' && message.imageStep) {
      return message.imageStep;
    }
  }
  return null;
}

/** One step of the indicator: done, the one the talk is in, or still to come. */
export type StepMark = 'done' | 'current' | 'todo';

export function markOf(step: ImageStep, current: ImageStep): StepMark {
  if (step < current) return 'done';
  return step === current ? 'current' : 'todo';
}

/**
 * The step the indicator shows: the stored one, or the next one at once after "Sang bước tiếp" while the reply
 * is still being written (FR-018: moves at once). Never past the closing.
 */
export function shownStep(
  stored: ImageStep,
  jumpedFrom: ImageStep | null,
  replying: boolean,
): ImageStep {
  if (!replying || jumpedFrom === null) return stored;
  return Math.min(4, Math.max(stored, jumpedFrom + 1)) as ImageStep;
}

/** "Sang bước tiếp" waits for the partner, and has nowhere to go from the closing. */
export function advanceDisabled(step: ImageStep, status: string, ended: boolean): boolean {
  return ended || status !== 'ready' || step >= 4;
}

/**
 * The pictures pinned at the top: the ones being shown now, else those of the newest message that put a picture in
 * front of the learner: a partner message with a stock photo, or the learner's own photo (feature 007, US4).
 */
export function pinnedPictures(
  messages: readonly Message[],
  live: readonly ImageCard[],
): { id: string | null; cards: readonly ImageCard[] } {
  if (live.length > 0) return { id: null, cards: live };
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    const kind = message?.author === 'partner' ? 'stock' : 'upload';
    if (message?.images?.some((card) => card.kind === kind)) {
      return { id: message.id, cards: message.images };
    }
  }
  return { id: null, cards: [] };
}
