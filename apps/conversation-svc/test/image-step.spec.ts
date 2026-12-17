import type { ImageStep } from '@echo-lingo/contracts';

import { nextImageStep, QUESTIONS_PER_STEP } from '../src/images/image-step';
import type { StepMessage } from '../src/images/image-step';

// T041 (feature 007, research R8, data-model.md messages.image_step): the step of the next partner
// message, from the stored history, with no model.

const partner = (imageStep: ImageStep | null, extra: Partial<StepMessage> = {}): StepMessage => ({
  author: 'partner',
  state: 'complete',
  imageStep,
  hasPicture: false,
  ...extra,
});
const learner = (extra: Partial<StepMessage> = {}): StepMessage => ({
  author: 'learner',
  state: 'complete',
  imageStep: null,
  hasPicture: false,
  ...extra,
});
/** The partner message that shows a picture is step 1. */
const opener = (): StepMessage => partner(1, { hasPicture: true });

describe('nextImageStep', () => {
  it('asks two questions per step', () => {
    expect(QUESTIONS_PER_STEP).toBe(2);
  });

  it('is step 1, question 1 with nothing said and with no picture in the history', () => {
    expect(nextImageStep([])).toEqual({ step: 1, question: 1 });
    expect(nextImageStep([partner(1), learner()])).toEqual({ step: 1, question: 1 });
  });

  it('keeps step 1 for the second question after the opener that shows the picture', () => {
    expect(nextImageStep([opener(), learner()])).toEqual({ step: 1, question: 2 });
  });

  it('moves to the next step after two questions, and again after two more', () => {
    const second = [opener(), learner(), partner(1), learner()];
    expect(nextImageStep(second)).toEqual({ step: 2, question: 1 });
    const third = [...second, partner(2), learner(), partner(2), learner()];
    expect(nextImageStep(third)).toEqual({ step: 3, question: 1 });
    const closing = [...third, partner(3), learner(), partner(3), learner()];
    expect(nextImageStep(closing)).toEqual({ step: 4, question: 1 });
  });

  it('stays at step 4', () => {
    const history = [
      opener(),
      learner(),
      partner(1),
      learner(),
      partner(2),
      learner(),
      partner(2),
      learner(),
      partner(3),
      learner(),
      partner(3),
      learner(),
      partner(4),
      learner(),
    ];
    expect(nextImageStep(history)).toEqual({ step: 4, question: 2 });
    expect(nextImageStep(history, true)).toEqual({ step: 4, question: 2 });
  });

  it('advance jumps to the next step at once, from any step', () => {
    expect(nextImageStep([opener(), learner()], true)).toEqual({ step: 2, question: 1 });
    const inStep2 = [opener(), learner(), partner(1), learner(), partner(2), learner()];
    expect(nextImageStep(inStep2, true)).toEqual({ step: 3, question: 1 });
  });

  it('advance does nothing when there is no picture yet', () => {
    expect(nextImageStep([partner(1), learner()], true)).toEqual({ step: 1, question: 1 });
  });

  it('a new stock picture restarts at step 1', () => {
    const history = [
      opener(),
      learner(),
      partner(1),
      learner(),
      partner(2),
      learner(),
      partner(1, { hasPicture: true }),
      learner(),
    ];
    expect(nextImageStep(history)).toEqual({ step: 1, question: 2 });
  });

  it('the first partner message after a learner upload is step 1', () => {
    const history = [
      opener(),
      learner(),
      partner(1),
      learner(),
      partner(2),
      learner({ hasPicture: true }),
    ];
    expect(nextImageStep(history)).toEqual({ step: 1, question: 1 });
    expect(nextImageStep([...history, partner(1), learner()])).toEqual({ step: 1, question: 2 });
  });

  it('a stopped or failed partner message counts for nothing', () => {
    const history = [opener(), learner(), partner(1, { state: 'stopped' }), learner()];
    expect(nextImageStep(history)).toEqual({ step: 1, question: 2 });
    const failed = [opener(), learner(), partner(1), learner(), partner(2, { state: 'failed' })];
    expect(nextImageStep(failed)).toEqual({ step: 2, question: 1 });
  });

  it('a picture that was stopped before it was saved does not start a segment', () => {
    const history = [opener(), learner(), partner(1, { hasPicture: true, state: 'stopped' })];
    expect(nextImageStep(history)).toEqual({ step: 1, question: 2 });
  });
});
