import { Injectable } from '@nestjs/common';

import { Clock } from '../../mc/clock';
import { McPlanService } from '../../mc/mc-plan.service';
import { SessionRepository } from '../../persistence/session.repository';
import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/**
 * Feature 009: after the reply is written and before it is stored, counts it in the stage when it
 * will be stored as complete (a stopped or failed reply counts nothing, so the stage tries again),
 * and sends the plan to the page just before `done`. It uses the same test the next step uses to
 * decide `complete`, so the count and the stored message agree.
 *
 * Chain of Responsibility pattern (https://refactoring.guru/design-patterns/chain-of-responsibility).
 */
@Injectable()
export class McProgressStep extends TurnStep {
  readonly name = 'mc-progress';

  constructor(
    private readonly sessions: SessionRepository,
    private readonly clock: Clock,
    private readonly plans: McPlanService,
  ) {
    super();
  }

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    const plan = context.session.plan;
    if (!plan || !context.stage) return next();
    const willBeComplete =
      !context.signal.aborted && context.failure === undefined && context.replyText.trim() !== '';
    if (willBeComplete) {
      const counted = await this.sessions.advancePlan(
        context.session.id,
        { stage: plan.stage, stageTurns: plan.stageTurns },
        { stage: plan.stage, stageTurns: plan.stageTurns + 1 },
      );
      if (counted) {
        context.session = {
          ...context.session,
          plan: { ...plan, stageTurns: plan.stageTurns + 1 },
        };
      }
    }
    const now = this.clock.now();
    const view = await this.plans.view(context.session, now);
    if (view) context.emit.mc({ plan: view, serverNow: now.toISOString() });
    await next();
  }
}
