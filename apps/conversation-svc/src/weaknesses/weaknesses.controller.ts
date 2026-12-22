import type { WeaknessProfile } from '@echo-lingo/contracts';
import { CurrentUserId } from '@echo-lingo/nest-common';
import { Controller, Get, Header } from '@nestjs/common';

import { WeaknessPracticeService } from './weakness-practice.service';

/** `/api/weaknesses*` through the gateway; the learner id comes from `x-user-id` (FR-024). */
@Controller('weaknesses')
export class WeaknessesController {
  constructor(private readonly weaknesses: WeaknessPracticeService) {}

  /** 200 `WeaknessProfile`: the list, or `not_enough` with how many sessions are still needed. */
  @Get()
  @Header('cache-control', 'no-store')
  list(@CurrentUserId() userId: string): Promise<WeaknessProfile> {
    return this.weaknesses.list(userId);
  }
}
