import type { PronunciationProgress, PronunciationSounds } from '@echo-lingo/contracts';
import { CurrentUserId } from '@echo-lingo/nest-common';
import { Controller, Get, Header, Query } from '@nestjs/common';

import { progressQueryPipe } from './progress.dto';
import type { LearnerProgress, ProgressQuery } from './progress.dto';
import { ProgressService } from './progress.service';

/**
 * contracts/progress-api.md & feature 010 (FB-16): the gateway forwards `/api/users/*` as
 * `/users/*`. No route takes a learner id: it always comes from `x-user-id`, so a learner reads
 * only their own rows.
 */
@Controller('users')
export class ProgressController {
  constructor(private readonly progress: ProgressService) {}

  @Get('me/pronunciation-progress')
  @Header('cache-control', 'no-store')
  read(@CurrentUserId() userId: string): Promise<PronunciationProgress> {
    return this.progress.read(userId);
  }

  @Get('me/pronunciation-sounds')
  @Header('cache-control', 'no-store')
  readSounds(@CurrentUserId() userId: string): Promise<PronunciationSounds> {
    return this.progress.readSounds(userId);
  }

  @Get('me/progress')
  @Header('cache-control', 'no-store')
  readOverview(
    @CurrentUserId() userId: string,
    @Query(progressQueryPipe) query: ProgressQuery,
  ): Promise<LearnerProgress> {
    return this.progress.readOverview(userId, query.days);
  }
}
