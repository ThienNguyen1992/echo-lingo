import { Injectable, Logger } from '@nestjs/common';

import { LearnerProfileClient } from '../../learners/learner-profile.client';
import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/**
 * Feature 012 (FR-004, FR-006): puts the learner's correction mode on the turn. The mode is read
 * from the profile at the start of every turn and never cached, so a switch made between two
 * turns (on the settings page or in the chat header) applies to the very next one.
 *
 * A spoken turn has the profile already (recognition reads it); a typed turn reads it here, and
 * the speech step then reuses that read instead of asking again. When the profile cannot be read
 * the turn goes on with no mode and so no correction: a reply never waits for or fails because of
 * corrections (FR-026). Logs nothing about what the learner said.
 */
@Injectable()
export class ResolveCorrectionModeStep extends TurnStep {
  readonly name = 'resolve-correction-mode';
  private readonly logger = new Logger(ResolveCorrectionModeStep.name);

  constructor(private readonly learners: LearnerProfileClient) {
    super();
  }

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    if (!context.profile) {
      try {
        context.profile = await this.learners.profile(context.session.userId);
      } catch (error) {
        this.logger.warn(
          `correction mode unavailable, no correction this turn (${errorName(error)})`,
        );
      }
    }
    context.correctionMode = context.profile?.correctionMode;
    await next();
  }
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}
