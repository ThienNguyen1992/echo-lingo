import { Injectable, Logger } from '@nestjs/common';

import { withoutDelay } from '../../corrections/without-delay';
import { LearnerProfileClient } from '../../learners/learner-profile.client';
import type { LearnerProfile } from '../../learners/learner-profile.client';
import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/** The reply waits for this read, so a hanging user-svc may cost it this much (read: 2 ms, slowest 145 ms). */
const PROFILE_TIMEOUT_MS = 1000;

/**
 * Feature 012 (FR-004, FR-006): puts the learner's correction mode on the turn. The mode is read
 * from the profile at the start of every turn and never cached, so a switch made between two
 * turns (on the settings page or in the chat header) applies to the very next one.
 *
 * A spoken turn has the profile already (recognition reads it); a typed turn reads it here, and
 * the speech step then reuses that read instead of asking again. When the profile cannot be read,
 * or is late, the turn goes on with no mode and so no correction (and no memories, feature 016): a
 * reply never waits long or fails because of corrections (FR-007, FR-026). Logs nothing about what
 * the learner said.
 */
@Injectable()
export class ResolveCorrectionModeStep extends TurnStep {
  readonly name = 'resolve-correction-mode';
  private readonly logger = new Logger(ResolveCorrectionModeStep.name);

  constructor(private readonly learners: LearnerProfileClient) {
    super();
  }

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    context.profile ??= await withoutDelay<LearnerProfile | undefined>(
      this.learners.profile(context.session.userId),
      undefined,
      this.logger,
      { limitMs: PROFILE_TIMEOUT_MS, lost: 'correction mode unavailable, no correction this turn' },
    );
    context.correctionMode = context.profile?.correctionMode;
    await next();
  }
}
