import { Injectable, Logger } from '@nestjs/common';

import { Clock } from '../../mc/clock';
import { FeedbackPicker } from '../../mc/feedback-picker';
import { planSnapshot } from '../../mc/mc-planner';
import { settleOnTurn } from '../../mc/session-state-machine';
import type { SessionRecord } from '../../persistence/records';
import { SessionRepository } from '../../persistence/session.repository';
import type { StageFeedbackData } from '../../prompts/prompt-builder';
import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/** A plan another writer moved under us is read again at most this many times. */
const ATTEMPTS = 3;

/**
 * Feature 009 (research R1): decides which stage this reply is written in, before the model is
 * asked. The stage comes from the stored plan, the service's clock and the learner's buttons, never
 * from any text. A change is stored with a compare-and-set, so of two tabs one wins and the other
 * simply reads the result. A session without a plan (made before the guided session) is untouched.
 *
 * Chain of Responsibility pattern (https://refactoring.guru/design-patterns/chain-of-responsibility):
 * placed just before the reply is generated; the stage text itself is added by `GenerateReplyStep`.
 */
@Injectable()
export class McStageStep extends TurnStep {
  readonly name = 'mc-stage';
  private readonly logger = new Logger(McStageStep.name);

  constructor(
    private readonly sessions: SessionRepository,
    private readonly clock: Clock,
    private readonly feedback: FeedbackPicker,
  ) {
    super();
  }

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    if (!context.session.plan) return next();
    const session = await this.settle(context.session);
    context.session = session;
    const plan = session.plan;
    if (plan) {
      const feedback = await this.dataFor(session, plan.stage);
      context.stage = {
        role: plan.partnerRole,
        stage: plan.stage,
        ...(feedback ? { feedback } : {}),
      };
    }
    await next();
  }

  /** Moves the plan to the stage this turn runs in, storing the change; returns the session as it now stands. */
  private async settle(session: SessionRecord): Promise<SessionRecord> {
    let current = session;
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      const snapshot = planSnapshot(current);
      if (!snapshot) return current;
      const now = this.clock.now();
      const settled = settleOnTurn(snapshot, now);
      if (!settled.changed) return current;
      const moved = await this.sessions.advancePlan(
        current.id,
        { stage: snapshot.stage, stageTurns: snapshot.stageTurns },
        { stage: settled.stage, stageTurns: 0, stageStartedAt: now },
      );
      if (moved) {
        this.logger.log(`session ${current.id} stage ${snapshot.stage} -> ${settled.stage}`);
        return {
          ...current,
          plan: { ...snapshot, stage: settled.stage, stageTurns: 0, stageStartedAt: now },
        };
      }
      const fresh = await this.sessions.findOwned(current.id, current.userId);
      if (!fresh) return current;
      current = fresh;
    }
    return current;
  }

  private async dataFor(
    session: SessionRecord,
    stage: string,
  ): Promise<StageFeedbackData | undefined> {
    return stage === 'feedback' || stage === 'closing' ? this.feedback.pick(session) : undefined;
  }
}
