import { CurrentUserId } from '@echo-lingo/nest-common';
import { Body, Controller, Param, Post, Res } from '@nestjs/common';
import type { Response } from 'express';

import { TurnsService } from './turns.service';

/**
 * Internal `POST /sessions/:id/turns` (SSE), called only by the gateway's socket relay; the
 * gateway answers 404 to the public path (research R12).
 */
@Controller('sessions')
export class TurnsController {
  constructor(private readonly turns: TurnsService) {}

  @Post(':id/turns')
  turn(
    @CurrentUserId() userId: string,
    @Param('id') id: string,
    @Body() body: unknown,
    @Res() res: Response,
  ): Promise<void> {
    return this.turns.run(userId, id, body, res);
  }
}
