import type { MistakeList } from '@echo-lingo/contracts';
import { CurrentUserId } from '@echo-lingo/nest-common';
import { Controller, Get, Header, HttpCode, Param, Post } from '@nestjs/common';

import { MistakesService } from './mistakes.service';

/** `/api/sessions/:id/mistakes*` through the gateway; the learner id comes from `x-user-id`. */
@Controller('sessions/:id/mistakes')
export class MistakesController {
  constructor(private readonly mistakes: MistakesService) {}

  /** 200 `MistakeList`, empty when the session had none; 404 when it is not the learner's. */
  @Get()
  @Header('cache-control', 'no-store')
  list(@CurrentUserId() userId: string, @Param('id') id: string): Promise<MistakeList> {
    return this.mistakes.list(userId, id);
  }

  /** 204, also when it was already dismissed; 404 when the session or mistake is not theirs. */
  @Post(':mistakeId/dismiss')
  @HttpCode(204)
  @Header('cache-control', 'no-store')
  async dismiss(
    @CurrentUserId() userId: string,
    @Param('id') id: string,
    @Param('mistakeId') mistakeId: string,
  ): Promise<void> {
    await this.mistakes.dismiss(userId, id, mistakeId);
  }
}
