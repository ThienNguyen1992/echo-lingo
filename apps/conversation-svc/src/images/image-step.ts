import type { ImageStep } from '@echo-lingo/contracts';

/** Research R8: how many questions the partner asks in one step before the next step begins. */
export const QUESTIONS_PER_STEP = 2;

/** The part of a stored message the step reads. */
export interface StepMessage {
  author: 'learner' | 'partner';
  state: string;
  /** The step saved on a partner message of an Image talk, else null. */
  imageStep: ImageStep | null;
  /** The message carries a stock photo (a partner message) or an uploaded one (a learner message). */
  hasPicture: boolean;
}

/** Where the next partner message of an Image talk stands. */
export interface ImageStepState {
  step: ImageStep;
  /** Which question of the step this message asks, from 1. */
  question: number;
}

export const FIRST_STEP: ImageStepState = { step: 1, question: 1 };

/**
 * Research R8: the step of the partner message about to be written, from the stored history (oldest
 * first, without the learner message being answered). A picture starts a segment: the partner message that
 * shows it is step 1, and so is the first partner message after a learner's uploaded photo. A later partner
 * message stays in its step until it has asked `QUESTIONS_PER_STEP` times, then the next step begins; the
 * closing step (4) stays 4. `advance` (the learner pressed "Sang bước tiếp") moves on at once. A stopped or
 * failed message counts for nothing. With no picture in the history the step stays 1: there is nothing to
 * describe yet. The model never decides the step; this does, and the prompt says so.
 */
export function nextImageStep(history: readonly StepMessage[], advance = false): ImageStepState {
  const start = history.findLastIndex(
    (message) => message.hasPicture && message.state === 'complete',
  );
  if (start < 0) return FIRST_STEP;
  const asked = history
    .slice(start)
    .filter((m) => m.author === 'partner' && m.state === 'complete' && m.imageStep !== null);
  const last = asked.at(-1);
  if (!last?.imageStep) return FIRST_STEP;
  const { imageStep: step } = last;
  const inStep = asked.filter((m) => m.imageStep === step).length;
  if (step === 4) return { step, question: inStep + 1 };
  if (advance || inStep >= QUESTIONS_PER_STEP)
    return { step: (step + 1) as ImageStep, question: 1 };
  return { step, question: inStep + 1 };
}
