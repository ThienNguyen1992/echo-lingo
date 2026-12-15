import type { PronunciationProgress } from '@echo-lingo/contracts';
import { CurrentUserId } from '@echo-lingo/nest-common';
import { Controller, Get, Header } from '@nestjs/common';

import { ProgressService } from './progress.service';

/**
 * contracts/progress-api.md: the gateway forwards `/api/users/*` as `/users/*`. No route takes a
 * learner id: it always comes from `x-user-id`, so a learner reads only their own rows.
 */
@Controller('users')
export class ProgressController {
  constructor(private readonly progress: ProgressService) {}

  @Get('me/pronunciation-progress')
  @Header('cache-control', 'no-store')
  read(@CurrentUserId() userId: string): Promise<PronunciationProgress> {
    return this.progress.read(userId);
  }
}
