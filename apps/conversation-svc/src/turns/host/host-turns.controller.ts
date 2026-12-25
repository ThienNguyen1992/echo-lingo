import { CurrentUserId } from '@echo-lingo/nest-common';
import { Body, Controller, Param, Post, Res } from '@nestjs/common';
import type { Response } from 'express';

import { TurnsService } from '../turns.service';

/**
 * Internal `POST /sessions/:id/turns/host` (SSE), called only by the gateway when the page asks the
 * host to speak because the learner stayed silent; the gateway answers 404 to the public path
 * (feature 009, contracts/rest-and-events.md §2).
 */
@Controller('sessions')
export class HostTurnsController {
  constructor(private readonly turns: TurnsService) {}

  @Post(':id/turns/host')
  host(
    @CurrentUserId() userId: string,
    @Param('id') id: string,
    @Body() body: unknown,
    @Res() res: Response,
  ): Promise<void> {
    return this.turns.runHost(userId, id, body, res);
  }
}
