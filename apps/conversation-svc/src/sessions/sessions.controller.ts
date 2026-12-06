import { CreateSessionRequest, REQUEST_ID_HEADER, RequestId } from '@echo-lingo/contracts';
import type { SessionDetail, SessionSummary } from '@echo-lingo/contracts';
import { CurrentUserId } from '@echo-lingo/nest-common';
import { Body, Controller, Get, Header, Headers, HttpCode, Param, Post } from '@nestjs/common';

import { ZodBodyPipe } from '../common/zod-body.pipe';

import { SessionsService } from './sessions.service';

/** `/api/sessions/*` through the gateway; the learner id always comes from `x-user-id`. */
@Controller('sessions')
export class SessionsController {
  constructor(private readonly sessions: SessionsService) {}

  /** 201 SessionDetail with the opener (or `openerError`). */
  @Post()
  @Header('cache-control', 'no-store')
  create(
    @CurrentUserId() userId: string,
    @Body(new ZodBodyPipe(CreateSessionRequest)) body: CreateSessionRequest,
  ): Promise<SessionDetail> {
    return this.sessions.create(userId, body.mode);
  }

  @Get(':id')
  @Header('cache-control', 'no-store')
  get(@CurrentUserId() userId: string, @Param('id') id: string): Promise<SessionDetail> {
    return this.sessions.get(userId, id);
  }

  /** 200 SessionSummary; idempotent (a second call returns the same values). */
  @Post(':id/end')
  @HttpCode(200)
  @Header('cache-control', 'no-store')
  end(
    @CurrentUserId() userId: string,
    @Param('id') id: string,
    @Headers(REQUEST_ID_HEADER) requestId?: string,
  ): Promise<SessionSummary> {
    const valid = RequestId.safeParse(requestId);
    return this.sessions.end(userId, id, valid.success ? valid.data : undefined);
  }
}
