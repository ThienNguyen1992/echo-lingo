import { CreateSessionRequest } from '@echo-lingo/contracts';
import type { SessionDetail } from '@echo-lingo/contracts';
import { CurrentUserId } from '@echo-lingo/nest-common';
import { Body, Controller, Get, Header, Param, Post } from '@nestjs/common';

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
}
