import type { TurnContext, TurnStep } from './turn-step';

/** DI token for the ordered list of steps. */
export const TURN_STEPS = Symbol('TURN_STEPS');
/** DI token for the steps of a spoken turn (recognition first, then the same as a typed turn). */
export const AUDIO_TURN_STEPS = Symbol('AUDIO_TURN_STEPS');
/** DI token for the steps of a turn that carries a photo (feature 007): the photo is checked first. */
export const IMAGE_TURN_STEPS = Symbol('IMAGE_TURN_STEPS');
/** DI token for the steps of the follow-up after a watched video (feature 006): no learner message. */
export const FOLLOW_UP_STEPS = Symbol('FOLLOW_UP_STEPS');

/** DI token for the steps of a host turn (feature 009): the host speaks, no learner message. */
export const HOST_TURN_STEPS = Symbol('HOST_TURN_STEPS');

/**
 * Chain of Responsibility (https://refactoring.guru/design-patterns/chain-of-responsibility):
 * runs a turn through its steps in order — validate → load history → store the learner message
 * → generate the reply → store the reply (research R3). A spoken turn starts with recognition:
 * transcribe → validate → load history → store → generate → store. Later features add steps (speech,
 * vocabulary, MC state) without touching the others.
 */
export class TurnPipeline {
  constructor(private readonly steps: readonly TurnStep[]) {}

  get stepNames(): string[] {
    return this.steps.map((step) => step.name);
  }

  run(context: TurnContext): Promise<void> {
    const dispatch = async (index: number): Promise<void> => {
      const step = this.steps[index];
      if (step) await step.handle(context, () => dispatch(index + 1));
    };
    return dispatch(0);
  }
}
