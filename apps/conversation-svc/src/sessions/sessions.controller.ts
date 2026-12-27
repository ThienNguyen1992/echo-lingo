import {
  CreateSessionRequest,
  ERROR_CODES,
  REQUEST_ID_HEADER,
  RequestId,
} from '@echo-lingo/contracts';
import type {
  ReplyHint,
  ReportRetryAccepted,
  SessionDetail,
  SessionPage,
  SessionSummary,
  SkipWarmupResult,
  UnavailableSessionReport,
} from '@echo-lingo/contracts';
import { ApiException, CurrentUserId } from '@echo-lingo/nest-common';
import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';

import { ZodBodyPipe } from '../common/zod-body.pipe';
import type { SessionReportPayload } from '../reports/report-schema';

import { ReplyHintService } from './reply-hint.service';
import { SessionReportsService } from './session-reports.service';
import { SessionStarter } from './session-starter.service';
import { SessionsService } from './sessions.service';

/** `/api/sessions/*` through the gateway; the learner id always comes from `x-user-id`. */
@Controller('sessions')
export class SessionsController {
  constructor(
    private readonly sessions: SessionsService,
    private readonly starter: SessionStarter,
    private readonly reports: SessionReportsService,
    private readonly hints: ReplyHintService,
  ) {}

  /** 201 SessionDetail with the opener (or `openerError`). */
  @Post()
  @Header('cache-control', 'no-store')
  create(
    @CurrentUserId() userId: string,
    @Body(new ZodBodyPipe(CreateSessionRequest)) body: CreateSessionRequest,
  ): Promise<SessionDetail> {
    return this.starter.create(userId, body);
  }

  /** 200 SessionPage; `page` ≥ 1 (default 1), else 400 VALIDATION_FAILED. */
  @Get()
  @Header('cache-control', 'no-store')
  list(@CurrentUserId() userId: string, @Query('page') page?: string): Promise<SessionPage> {
    return this.sessions.list(userId, parsePage(page));
  }

  @Get(':id')
  @Header('cache-control', 'no-store')
  get(@CurrentUserId() userId: string, @Param('id') id: string): Promise<SessionDetail> {
    return this.sessions.get(userId, id);
  }

  /** 202 while generating, 200 when ready/short, 404 unowned/missing, 409 session open (FB-10). */
  @Get(':id/report')
  @Header('cache-control', 'no-store')
  async report(
    @CurrentUserId() userId: string,
    @Param('id') id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<
    SessionReportPayload | UnavailableSessionReport | { sessionId: string; status: 'pending' }
  > {
    const answer = await this.reports.report(userId, id);
    res.status(answer.status);
    return answer.body;
  }

  /** 202 when an unavailable report is being made again; 404 not the owner's, 409 not unavailable, 429 3 tries used. */
  @Post(':id/report/retry')
  @HttpCode(202)
  @Header('cache-control', 'no-store')
  retryReport(
    @CurrentUserId() userId: string,
    @Param('id') id: string,
    @Headers(REQUEST_ID_HEADER) requestId?: string,
  ): Promise<ReportRetryAccepted> {
    const valid = RequestId.safeParse(requestId);
    return this.reports.retryReport(userId, id, valid.success ? valid.data : undefined);
  }

  /** Feature 009: 200 `{ plan }`; harmless to repeat; 409 MC_NOT_ACTIVE (no plan) or SESSION_ENDED. */
  @Post(':id/mc/skip-warmup')
  @HttpCode(200)
  @Header('cache-control', 'no-store')
  skipWarmup(@CurrentUserId() userId: string, @Param('id') id: string): Promise<SkipWarmupResult> {
    return this.sessions.skipWarmup(userId, id);
  }

  /** 200 `ReplyHint`; 404 not the owner's, 409 SESSION_ENDED, 503 with the model's error code. */
  @Post(':id/hint')
  @HttpCode(200)
  @Header('cache-control', 'no-store')
  hint(@CurrentUserId() userId: string, @Param('id') id: string): Promise<ReplyHint> {
    return this.hints.hint(userId, id);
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

function parsePage(raw: string | undefined): number {
  if (raw === undefined) return 1;
  const page = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(page) || page < 1) {
    throw new ApiException(400, ERROR_CODES.VALIDATION_FAILED, 'page must be 1 or more');
  }
  return page;
}
