import { StartWeaknessPracticeRequest } from '@echo-lingo/contracts';
import type { PracticePreview, SessionDetail, WeaknessProfile } from '@echo-lingo/contracts';
import { CurrentUserId } from '@echo-lingo/nest-common';
import { Body, Controller, Get, Header, HttpStatus, Post, Res } from '@nestjs/common';
import type { Response } from 'express';

import { ZodBodyPipe } from '../common/zod-body.pipe';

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

  /** 200 `PracticePreview`; `canStart = false` when there is nothing to practise. Creates nothing. */
  @Get('practice/preview')
  @Header('cache-control', 'no-store')
  preview(@CurrentUserId() userId: string): Promise<PracticePreview> {
    return this.weaknesses.preview(userId);
  }

  /**
   * 201 `SessionDetail` of the new practice conversation, 200 when a repeat gets the one already
   * made; 409 NO_WEAKNESS, 422 TOPIC_REJECTED, 429 TOPIC_LIMIT_REACHED, 503 when a model fails.
   */
  @Post('practice')
  @Header('cache-control', 'no-store')
  async start(
    @CurrentUserId() userId: string,
    @Body(new ZodBodyPipe(StartWeaknessPracticeRequest)) body: StartWeaknessPracticeRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionDetail> {
    const { session, created } = await this.weaknesses.start(userId, body);
    res.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return session;
  }
}
