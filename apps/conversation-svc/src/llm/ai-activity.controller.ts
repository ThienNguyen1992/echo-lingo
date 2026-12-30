import type { AiActivity } from '@echo-lingo/contracts';
import { CurrentUserId } from '@echo-lingo/nest-common';
import { Controller, Get, Header } from '@nestjs/common';

import { AiActivityLog } from './ai-activity.log';

/** `/api/ai/activity` through the gateway, for signed-in learners: it holds no text and no learner id. */
@Controller('ai')
export class AiActivityController {
  constructor(private readonly log: AiActivityLog) {}

  @Get('activity')
  @Header('cache-control', 'no-store')
  activity(@CurrentUserId() _userId: string): AiActivity {
    return this.log.report();
  }
}
