import { CurrentUserId } from '@echo-lingo/nest-common';
import { Body, Controller, Param, Post, Res } from '@nestjs/common';
import type { Response } from 'express';

import { TurnsService } from '../turns.service';

/**
 * Internal `POST /sessions/:id/video-follow-ups` (SSE), called only by the gateway when the page
 * reports a watched video; the gateway answers 404 to the public path (feature 006, R7, R11).
 */
@Controller('sessions')
export class FollowUpController {
  constructor(private readonly turns: TurnsService) {}

  @Post(':id/video-follow-ups')
  followUp(
    @CurrentUserId() userId: string,
    @Param('id') id: string,
    @Body() body: unknown,
    @Res() res: Response,
  ): Promise<void> {
    return this.turns.runFollowUp(userId, id, body, res);
  }
}
