import {
  PRACTICE_LIMITS,
  REPORT_LIMITS,
  REPORT_RETRY_LIMIT,
  TOPIC_LIMITS,
} from '@echo-lingo/contracts';
import type {
  GoalResult,
  ReportFailureKind,
  ReportPractice,
  ReviewItem,
} from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import { DbNull } from '../generated/prisma/internal/prismaNamespace';
import type { InputJsonValue } from '../generated/prisma/internal/prismaNamespace';

import { PrismaService } from './prisma.service';
import type {
  ReportCorrectionItem,
  ReportGoodPhraseItem,
  ReportVocabularyItem,
  SessionReportRecord,
  SessionReportStatus,
} from './records';
import type { NewOutboxEvent } from './session.repository';

/** Data written to create or update a session's report (the repository manages `id` and `createdAt`). */
export type NewSessionReport = Omit<
  SessionReportRecord,
  | 'id'
  | 'createdAt'
  | 'retryCount'
  | 'failureKind'
  | 'practice'
  | 'goalResults'
  | 'analysedRecentOnly'
> &
  Partial<Pick<SessionReportRecord, 'practice' | 'goalResults' | 'analysedRecentOnly'>>;

/** What pressing "Try again" did (research R7). */
export type RetryOutcome =
  | { outcome: 'accepted'; retriesLeft: number }
  | { outcome: 'missing' }
  | { outcome: 'not_unavailable' }
  | { outcome: 'limit' };

/** Thrown when a report payload breaks a domain invariant (negative metrics or bad status/score). */
export class InvalidSessionReport extends Error {
  constructor(reason: string) {
    super(`session report rejected: ${reason}`);
    this.name = 'InvalidSessionReport';
  }
}

/** A learner-made topic has 2 to 4 goals (data-model.md SessionReport.goal_results). */
const MAX_GOAL_RESULTS = TOPIC_LIMITS.goals.max;

const VALID_STATUSES: ReadonlySet<SessionReportStatus> = new Set(['pending', 'ready', 'short']);

function checkOptionalNonNegative(value: number | null, label: string): void {
  if (value !== null && (!Number.isFinite(value) || value < 0)) {
    throw new InvalidSessionReport(`${label} must be non-negative or null`);
  }
}

/** The report v2 rules (data-model.md SessionReport.practice_minutes, good_phrases, review_items). */
function checkReportV2(item: NewSessionReport): void {
  if (!Number.isInteger(item.practiceMinutes) || item.practiceMinutes < 0) {
    throw new InvalidSessionReport('practiceMinutes must be a non-negative integer');
  }
  const tooMany = (count: number, max: number) => count > max;
  if (tooMany(item.goodPhrases.length, REPORT_LIMITS.maxGoodPhrases)) {
    throw new InvalidSessionReport('too many good phrases');
  }
  if (tooMany(item.reviewItems.length, REPORT_LIMITS.maxReviewItems)) {
    throw new InvalidSessionReport('too many review items');
  }
  checkPractice(item);
}

/** The practice rules (data-model.md SessionReport.practice, goal_results). */
function checkPractice(item: NewSessionReport): void {
  if ((item.practice?.listening.length ?? 0) > PRACTICE_LIMITS.maxListening) {
    throw new InvalidSessionReport('too many listening items');
  }
  if ((item.goalResults?.length ?? 0) > MAX_GOAL_RESULTS) {
    throw new InvalidSessionReport('too many goal results');
  }
}

/** Application-side validation shared by both the Prisma and in-memory adapters. */
export function prepareSessionReport(item: NewSessionReport): NewSessionReport {
  if (!VALID_STATUSES.has(item.status)) {
    throw new InvalidSessionReport('invalid status');
  }
  checkOptionalNonNegative(item.wordsPerMinute, 'wordsPerMinute');
  if (!Number.isInteger(item.fillerCount) || item.fillerCount < 0) {
    throw new InvalidSessionReport('fillerCount must be a non-negative integer');
  }
  checkReportV2(item);
  if (!Number.isFinite(item.avgTurnWords) || item.avgTurnWords < 0) {
    throw new InvalidSessionReport('avgTurnWords must be non-negative');
  }
  checkOptionalNonNegative(item.avgPronunciationScore, 'avgPronunciationScore');
  if (item.avgPronunciationScore !== null && item.avgPronunciationScore > 100) {
    throw new InvalidSessionReport('avgPronunciationScore must be at most 100');
  }
  return {
    ...item,
    summary: item.summary.trim(),
    corrections: item.corrections.map((c) => ({ ...c })),
    vocabulary: item.vocabulary.map((v) => ({ ...v })),
    goodPhrases: item.goodPhrases.map((p) => ({ ...p })),
    reviewItems: item.reviewItems.map((r) => ({ ...r })),
    practice: item.practice ?? null,
    goalResults: item.goalResults ?? null,
    analysedRecentOnly: Boolean(item.analysedRecentOnly),
  };
}

/**
 * Repository pattern (https://martinfowler.com/eaaCatalog/repository.html) for feature 010
 * `session_reports`. Learner-facing reads filter by `userId` through `session` so no learner can
 * read another learner's report.
 */
export abstract class SessionReportRepository {
  /** Inserts or updates the unique report for `item.sessionId`. Throws `InvalidSessionReport`. */
  abstract upsert(item: NewSessionReport): Promise<SessionReportRecord>;
  /**
   * Atomically stores a finished report and writes one or more outbox events if no completed
   * (`ready` or `short`) report already exists for `item.sessionId`.
   */
  abstract saveAndEnqueue(
    item: NewSessionReport,
    event: (report: SessionReportRecord) => NewOutboxEvent | NewOutboxEvent[],
  ): Promise<{ report: SessionReportRecord; saved: boolean }>;
  /** Inserts a `pending` row if no report exists yet for `sessionId`; otherwise returns the existing one. */
  abstract createPending(sessionId: string): Promise<SessionReportRecord>;
  /** Reads a report only when the session belongs to `userId`; returns `null` otherwise. */
  abstract findBySession(userId: string, sessionId: string): Promise<SessionReportRecord | null>;
  /** Reads a report by `sessionId` for internal workers (idempotency checks). */
  abstract findBySessionId(sessionId: string): Promise<SessionReportRecord | null>;
  /**
   * Ends a report that could not be made as `unavailable` with the kind of failure. Returns `null`
   * and changes nothing when a finished (`ready` or `short`) report already exists.
   */
  abstract markUnavailable(
    sessionId: string,
    failureKind: ReportFailureKind,
  ): Promise<SessionReportRecord | null>;
  /**
   * "Try again" (FR-031): in one transaction, an `unavailable` report of this learner with fewer than
   * 3 presses becomes `pending` again, `retry_count` grows by one, and `event` is written to the outbox.
   */
  abstract requestRetry(
    userId: string,
    sessionId: string,
    event: () => NewOutboxEvent,
  ): Promise<RetryOutcome>;
}

/** Adapter pattern: SessionReportRepository backed by PostgreSQL via Prisma. */
@Injectable()
export class PrismaSessionReportRepository extends SessionReportRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async upsert(item: NewSessionReport): Promise<SessionReportRecord> {
    const clean = prepareSessionReport(item);
    const data = toPrismaData(clean);
    const row = await this.prisma.sessionReport.upsert({
      where: { sessionId: clean.sessionId },
      create: { sessionId: clean.sessionId, ...data },
      update: data,
    });
    return toRecord(row);
  }

  async saveAndEnqueue(
    item: NewSessionReport,
    event: (report: SessionReportRecord) => NewOutboxEvent | NewOutboxEvent[],
  ): Promise<{ report: SessionReportRecord; saved: boolean }> {
    const clean = prepareSessionReport(item);
    const data = toPrismaData(clean);
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.sessionReport.findUnique({ where: { sessionId: clean.sessionId } });
      if (existing && (existing.status === 'ready' || existing.status === 'short')) {
        return { report: toRecord(existing), saved: false };
      }
      const row = await tx.sessionReport.upsert({
        where: { sessionId: clean.sessionId },
        create: { sessionId: clean.sessionId, ...data },
        update: data,
      });
      const report = toRecord(row);
      for (const { eventId, type, envelope } of toEventList(event(report))) {
        await tx.outboxEvent.create({
          data: { eventId, type, envelope: envelope as InputJsonValue },
        });
      }
      return { report, saved: true };
    });
  }

  async createPending(sessionId: string): Promise<SessionReportRecord> {
    await this.prisma.sessionReport.createMany({
      data: [{ sessionId, status: 'pending' }],
      skipDuplicates: true,
    });
    const row = await this.prisma.sessionReport.findUniqueOrThrow({ where: { sessionId } });
    return toRecord(row);
  }

  async findBySession(userId: string, sessionId: string): Promise<SessionReportRecord | null> {
    const row = await this.prisma.sessionReport.findFirst({
      where: { sessionId, session: { userId } },
    });
    return row ? toRecord(row) : null;
  }

  async findBySessionId(sessionId: string): Promise<SessionReportRecord | null> {
    const row = await this.prisma.sessionReport.findUnique({ where: { sessionId } });
    return row ? toRecord(row) : null;
  }

  async markUnavailable(
    sessionId: string,
    failureKind: ReportFailureKind,
  ): Promise<SessionReportRecord | null> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.sessionReport.findUnique({ where: { sessionId } });
      if (existing && (existing.status === 'ready' || existing.status === 'short')) return null;
      const row = await tx.sessionReport.upsert({
        where: { sessionId },
        create: { sessionId, status: 'unavailable', failureKind },
        update: { status: 'unavailable', failureKind },
      });
      return toRecord(row);
    });
  }

  async requestRetry(
    userId: string,
    sessionId: string,
    event: () => NewOutboxEvent,
  ): Promise<RetryOutcome> {
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.sessionReport.findFirst({ where: { sessionId, session: { userId } } });
      if (!row) return { outcome: 'missing' };
      if (row.status !== 'unavailable') return { outcome: 'not_unavailable' };
      if (row.retryCount >= REPORT_RETRY_LIMIT) return { outcome: 'limit' };
      // The same press twice at once: only the one that still sees the old count wins.
      const moved = await tx.sessionReport.updateMany({
        where: { id: row.id, status: 'unavailable', retryCount: row.retryCount },
        data: { status: 'pending', retryCount: row.retryCount + 1, failureKind: null },
      });
      if (moved.count === 0) return { outcome: 'not_unavailable' };
      const { eventId, type, envelope } = event();
      await tx.outboxEvent.create({
        data: { eventId, type, envelope: envelope as InputJsonValue },
      });
      return { outcome: 'accepted', retriesLeft: REPORT_RETRY_LIMIT - row.retryCount - 1 };
    });
  }
}

/** Normalises one or many outbox events passed to `saveAndEnqueue` (feature 011 T003). */
export function toEventList(events: NewOutboxEvent | NewOutboxEvent[]): NewOutboxEvent[] {
  return Array.isArray(events) ? events : [events];
}

function toPrismaData(item: NewSessionReport) {
  return {
    status: item.status,
    summary: item.summary,
    corrections: item.corrections as unknown as InputJsonValue,
    vocabulary: item.vocabulary as unknown as InputJsonValue,
    goodPhrases: item.goodPhrases as unknown as InputJsonValue,
    reviewItems: item.reviewItems as unknown as InputJsonValue,
    practiceMinutes: item.practiceMinutes,
    practice: jsonOrNull(item.practice),
    goalResults: jsonOrNull(item.goalResults),
    failureKind: null,
    wordsPerMinute: item.wordsPerMinute,
    fillerCount: item.fillerCount,
    avgTurnWords: item.avgTurnWords,
    avgPronunciationScore: item.avgPronunciationScore,
    analysedRecentOnly: Boolean(item.analysedRecentOnly),
  };
}

/** A nullable JSON column: `null` must be written as SQL NULL, not as the JSON value `null`. */
function jsonOrNull(value: unknown): InputJsonValue | typeof DbNull {
  return value === null || value === undefined ? DbNull : (value as InputJsonValue);
}

function toRecord(row: {
  id: string;
  sessionId: string;
  status: SessionReportStatus;
  summary: string;
  corrections: unknown;
  vocabulary: unknown;
  goodPhrases: unknown;
  reviewItems: unknown;
  practiceMinutes: number;
  practice: unknown;
  goalResults: unknown;
  retryCount: number;
  failureKind: string | null;
  wordsPerMinute: number | null;
  fillerCount: number;
  avgTurnWords: number;
  avgPronunciationScore: number | null;
  analysedRecentOnly: boolean;
  createdAt: Date;
}): SessionReportRecord {
  return {
    id: row.id,
    sessionId: row.sessionId,
    status: row.status,
    summary: row.summary,
    corrections: readCorrections(row.corrections),
    vocabulary: (Array.isArray(row.vocabulary) ? row.vocabulary : []) as ReportVocabularyItem[],
    goodPhrases: (Array.isArray(row.goodPhrases) ? row.goodPhrases : []) as ReportGoodPhraseItem[],
    reviewItems: (Array.isArray(row.reviewItems) ? row.reviewItems : []) as ReviewItem[],
    practiceMinutes: row.practiceMinutes,
    practice: (row.practice ?? null) as ReportPractice | null,
    goalResults: Array.isArray(row.goalResults) ? (row.goalResults as GoalResult[]) : null,
    retryCount: row.retryCount,
    failureKind: (row.failureKind as ReportFailureKind | null) ?? null,
    wordsPerMinute: row.wordsPerMinute,
    fillerCount: row.fillerCount,
    avgTurnWords: row.avgTurnWords,
    avgPronunciationScore: row.avgPronunciationScore,
    analysedRecentOnly: row.analysedRecentOnly,
    createdAt: row.createdAt,
  };
}

/** A mistake stored before report v2 has no category: it reads as `other` (data-model.md ReportCorrection.category). */
function readCorrections(value: unknown): ReportCorrectionItem[] {
  if (!Array.isArray(value)) return [];
  return value.map((c: Partial<ReportCorrectionItem>) => ({
    ...(c as ReportCorrectionItem),
    category: c.category ?? 'other',
  }));
}
