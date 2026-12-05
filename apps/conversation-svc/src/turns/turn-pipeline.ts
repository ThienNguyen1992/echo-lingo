import type { TurnContext, TurnStep } from './turn-step';

/** DI token for the ordered list of steps. */
export const TURN_STEPS = Symbol('TURN_STEPS');

/**
 * Chain of Responsibility (https://refactoring.guru/design-patterns/chain-of-responsibility):
 * runs a turn through its steps in order — validate → load history → store the learner message
 * → generate the reply → store the reply (research R3). Later features add steps (speech,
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
