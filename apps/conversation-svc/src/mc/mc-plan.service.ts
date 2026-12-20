import type { SessionPlan } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import type { SessionRecord } from '../persistence/records';

import { FeedbackPicker } from './feedback-picker';
import { toSessionPlan } from './mc-planner';

/**
 * The plan as the page gets it, with the practice sentence once the session is in its closing
 * stage (data-model.md "Derived"). Reading the mistakes costs a query, so only the closing asks.
 */
@Injectable()
export class McPlanService {
  constructor(private readonly feedback: FeedbackPicker) {}

  async view(session: SessionRecord, now: Date): Promise<SessionPlan | null> {
    const plan = toSessionPlan(session, now);
    if (!plan || plan.stage !== 'closing') return plan;
    const { practice } = await this.feedback.pick(session);
    return { ...plan, practice: practice ? { text: practice } : null };
  }
}
