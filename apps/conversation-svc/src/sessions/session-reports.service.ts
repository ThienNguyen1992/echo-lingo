import {
  createEnvelope,
  ERROR_CODES,
  REPORT_RETRY_LIMIT,
  ROUTING_KEYS,
  WEAKNESS_LIMITS,
} from '@echo-lingo/contracts';
import type {
  ReportRetryAccepted,
  UnavailableSessionReport,
  WeaknessPracticeReport,
} from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { OutboxRelay } from '@echo-lingo/nest-common/messaging';
import { Injectable } from '@nestjs/common';

import type { SessionRecord, SessionReportRecord } from '../persistence/records';
import { SessionReportRepository } from '../persistence/session-report.repository';
import type { SessionReportPayload } from '../reports/report-schema';
import { weaknessPracticeReport } from '../reports/weakness-practice-report';
import { WeaknessHistoryRepository } from '../weaknesses/weakness-history.repository';

import { toSessionReport } from './session-view';
import { SessionsService } from './sessions.service';

const DAY_MS = 24 * 60 * 60 * 1000;

/** How long after the end a missing report still counts as "being made" (the worker takes seconds). */
export const REPORT_WAIT_MS = 10 * 60_000;

/** What `GET /sessions/:id/report` answers: 202 while being made, 200 for everything else. */
export type ReportAnswer =
  | { status: 202; body: { sessionId: string; status: 'pending' } }
  | { status: 200; body: SessionReportPayload | UnavailableSessionReport };

/** Reading a conversation's report and asking for another try (feature 010). */
@Injectable()
export class SessionReportsService {
  constructor(
    private readonly sessions: SessionsService,
    private readonly reports: SessionReportRepository,
    private readonly weaknessHistory: WeaknessHistoryRepository,
    private readonly relay: OutboxRelay,
  ) {}

  /**
   * Reads the post-session report (FB-10): 202 when pending, 200 when ready, short or unavailable,
   * 409 if still open. A report that cannot be made ends as `unavailable` (FR-018), so a row that is
   * `pending` is always being worked on (also after "Try again", long after the end); only a
   * conversation with no row at all (older than reports) gives up after the wait.
   */
  async report(userId: string, id: string): Promise<ReportAnswer> {
    const session = await this.sessions.requireOwned(userId, id);
    if (session.status !== 'ended') {
      throw new ApiException(409, 'SESSION_NOT_ENDED', 'Conversation has not ended yet');
    }
    const found = await this.reports.findBySession(userId, id);
    if (found?.status === 'unavailable') {
      return {
        status: 200,
        body: {
          sessionId: id,
          status: 'unavailable',
          retriesLeft: REPORT_RETRY_LIMIT - found.retryCount,
        },
      };
    }
    if (!found) {
      if (reportWaitIsOver(session.endedAt)) {
        throw new ApiException(404, ERROR_CODES.NOT_FOUND, 'No report for this conversation');
      }
      return { status: 202, body: { sessionId: id, status: 'pending' } };
    }
    if (found.status === 'pending')
      return { status: 202, body: { sessionId: id, status: 'pending' } };
    const weaknessPractice = await this.practiceBlock(session, found);
    return {
      status: 200,
      body: { ...toSessionReport(found), ...(weaknessPractice ? { weaknessPractice } : {}) },
    };
  }

  /**
   * Feature 014 (FR-022): what a practice session did for the weak points it was made for. Computed
   * on read from stored corrections. None for other sessions, nor for a `short` report: its
   * corrections were never analysed, so a zero there would say nothing.
   */
  private async practiceBlock(
    { userId, startedAt, weaknessFocus }: SessionRecord,
    report: SessionReportRecord,
  ): Promise<WeaknessPracticeReport | null> {
    if (!weaknessFocus || report.status !== 'ready') return null;
    const earlier = await this.weaknessHistory.load(userId, {
      since: new Date(startedAt.getTime() - WEAKNESS_LIMITS.historyDays * DAY_MS),
      before: startedAt,
      take: WEAKNESS_LIMITS.maxHistorySessions,
    });
    return weaknessPracticeReport(weaknessFocus, report.corrections, earlier);
  }

  /**
   * "Try again" (FR-031): an `unavailable` report of this learner goes back to `pending` and a
   * `session.report_requested` event is written with it (Transactional Outbox). 404 when it is not
   * the learner's, 409 when the report is not `unavailable`, 429 when the 3 tries are used.
   */
  async retryReport(userId: string, id: string, requestId?: string): Promise<ReportRetryAccepted> {
    await this.sessions.requireOwned(userId, id);
    const result = await this.reports.requestRetry(userId, id, () => {
      const envelope = createEnvelope(
        ROUTING_KEYS.SESSION_REPORT_REQUESTED,
        { userId, sessionId: id },
        { requestId },
      );
      return { eventId: envelope.eventId, type: envelope.type, envelope };
    });
    switch (result.outcome) {
      case 'missing':
        throw new ApiException(404, ERROR_CODES.NOT_FOUND, 'No report for this conversation');
      case 'not_unavailable':
        throw new ApiException(
          409,
          'REPORT_NOT_RETRYABLE',
          'This report does not need another try',
        );
      case 'limit':
        throw new ApiException(
          429,
          'REPORT_RETRY_LIMIT',
          'The report was tried the most times it can',
        );
      case 'accepted':
        void this.relay.kick();
        return { sessionId: id, status: 'pending', retriesLeft: result.retriesLeft };
    }
  }
}

function reportWaitIsOver(endedAt: Date | null, now = Date.now()): boolean {
  return endedAt !== null && now - endedAt.getTime() > REPORT_WAIT_MS;
}
