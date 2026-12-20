import { Module } from '@nestjs/common';

import { Clock, SystemClock } from './clock';
import { FeedbackPicker } from './feedback-picker';
import { McPlanService } from './mc-plan.service';

/** Feature 009: what the stage engine needs: the clock, the feedback data and the plan view. */
@Module({
  providers: [{ provide: Clock, useClass: SystemClock }, FeedbackPicker, McPlanService],
  exports: [Clock, FeedbackPicker, McPlanService],
})
export class McModule {}
