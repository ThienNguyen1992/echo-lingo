import { setTimeout as sleep } from 'node:timers/promises';

import { createEnvelope, ROUTING_KEYS } from '@echo-lingo/contracts';
import type { EventEnvelope } from '@echo-lingo/contracts';
import type { ProcessedEventStore } from '@echo-lingo/nest-common/messaging';
import { EventSubscriber, InMemoryProcessedEventStore } from '@echo-lingo/nest-common/messaging';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';

import { OutboxRelay } from '../events/outbox-relay';
import { LlmError } from '../llm/llm-provider';
import { MessageRepository } from '../persistence/message.repository';
import { MistakeRepository } from '../persistence/mistake.repository';
import type { SessionRecord } from '../persistence/records';
import { SessionReportRepository } from '../persistence/session-report.repository';
import { SessionRepository } from '../persistence/session.repository';

import { SessionReportBuilder } from './session-report.builder';
import { ReportAnalysisFailed } from './transcript-analyzer';

/** Durable queue for report generation; failed deliveries nack to `english.events.dlx` → dead queue. */
export const REPORT_QUEUE = 'conversation-svc.session.ended';

export const REPORT_WORKER_OPTIONS = Symbol('REPORT_WORKER_OPTIONS');

export interface ReportWorkerOptions {
  /** Retries after the first failed attempt on transient errors before dead-lettering. */
  maxRetries: number;
  /** Delay between transient retries (ms). */
  retryDelayMs: number;
  /** Tracks handled `eventId` deliveries across in-memory retries / redeliveries. */
  processedEvents?: ProcessedEventStore;
}

const DEFAULT_OPTIONS: ReportWorkerOptions = {
  maxRetries: 2,
  retryDelayMs: 500,
};

/**
 * Consumes `session.ended` from its own durable queue (`FB-02`), builds the post-session report
 * (`FB-07`, `FB-11`), stores it atomically with a `session.report_ready` outbox event (`FB-08`), and
 * stays idempotent on redelivery (`FB-09`). Transient errors retry up to `maxRetries`; permanent or
 * exhausted failures reject into the dead-letter queue (`english.events.dead`).
 */
@Injectable()
export class ReportWorker {
  private readonly logger = new Logger(ReportWorker.name);
  private readonly options: ReportWorkerOptions;
  private readonly processed: ProcessedEventStore;

  constructor(
    private readonly sessions: SessionRepository,
    private readonly messages: MessageRepository,
    private readonly mistakes: MistakeRepository,
    private readonly reports: SessionReportRepository,
    private readonly builder: SessionReportBuilder,
    private readonly relay: OutboxRelay,
    @Optional() @Inject(REPORT_WORKER_OPTIONS) options: Partial<ReportWorkerOptions> = {},
  ) {
    this.options = { ...DEFAULT_OPTIONS, ...options };
    this.processed = options.processedEvents ?? new InMemoryProcessedEventStore();
  }

  @EventSubscriber({ type: ROUTING_KEYS.SESSION_ENDED, queue: REPORT_QUEUE })
  async onSessionEnded(envelope: EventEnvelope<'session.ended'>): Promise<void> {
    const { userId, sessionId } = envelope.payload;
    const existing = await this.reports.findBySessionId(sessionId);
    if (existing && (existing.status === 'ready' || existing.status === 'short')) {
      this.logger.log({ eventId: envelope.eventId, sessionId }, 'report already exists, skipping');
      return;
    }

    const session = await this.sessions.findOwned(sessionId, userId);
    if (!session) {
      this.logger.warn({ eventId: envelope.eventId, sessionId }, 'session missing for ended event');
      return;
    }

    const { saved } = await this.runWithBoundedRetries(session, envelope);
    await this.processed.markProcessed(envelope.eventId, envelope.type);
    if (saved) void this.relay.kick();
  }

  private async runWithBoundedRetries(
    session: SessionRecord,
    envelope: EventEnvelope<'session.ended'>,
  ): Promise<{ saved: boolean }> {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await this.buildAndSave(session, envelope.requestId);
      } catch (error) {
        if (!isTransientFailure(error) || attempt >= this.options.maxRetries) {
          this.logger.warn(
            { eventId: envelope.eventId, sessionId: session.id, attempt },
            'report worker rejected event to DLQ',
          );
          throw error;
        }
        this.logger.warn(
          { eventId: envelope.eventId, sessionId: session.id, attempt: attempt + 1 },
          'transient report generation failure, retrying',
        );
        if (this.options.retryDelayMs > 0) await sleep(this.options.retryDelayMs);
      }
    }
  }

  private async buildAndSave(
    session: SessionRecord,
    requestId?: string,
  ): Promise<{ saved: boolean }> {
    const [turns, savedMistakes] = await Promise.all([
      this.messages.listBySession(session.id),
      this.mistakes.listBySession(session.userId, session.id),
    ]);
    const draft = await this.builder.buildForSession({
      sessionId: session.id,
      userId: session.userId,
      level: session.cefrLevel,
      messages: turns,
      savedMistakes,
      durationSec: session.durationSec,
    });
    const result = await this.reports.saveAndEnqueue(draft, (report) => {
      const event = createEnvelope(
        ROUTING_KEYS.SESSION_REPORT_READY,
        {
          userId: session.userId,
          sessionId: session.id,
          wpm: report.wordsPerMinute ?? 0,
          correctionCount: report.corrections.length,
          pronunciationAvg: report.avgPronunciationScore,
        },
        { requestId },
      );
      return { eventId: event.eventId, type: event.type, envelope: event };
    });
    return { saved: result.saved };
  }
}

function isTransientFailure(error: unknown): boolean {
  if (error instanceof ReportAnalysisFailed) {
    return error.kind === 'timeout' || error.kind === 'unavailable';
  }
  if (error instanceof LlmError) {
    return error.transient || error.kind === 'rate_limited';
  }
  return false;
}
