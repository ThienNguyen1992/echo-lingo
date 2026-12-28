import type { PronunciationProgress } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import { Prisma } from '../generated/prisma/client';
import { buildLearnerProgress } from '../progress/overview-builder';
import type { LearnerProgress } from '../progress/progress.dto';
import { shiftDay } from '../progress/vietnam-day';

import { PrismaService } from './prisma.service';

export interface AttemptScores {
  overall: number;
  accuracy: number;
  fluency: number;
  prosody: number;
}

export interface AttemptToRecord {
  eventId: string;
  type: string;
  userId: string;
  category: string;
  /** The calendar day of the attempt (Asia/Ho_Chi_Minh), `YYYY-MM-DD`. */
  day: string;
  scores: AttemptScores;
  occurredAt: Date;
  /** Each sound of the attempt, in the order said; `heard: ""` is a sound left out. */
  sounds?: { expected: string; heard: string }[];
}

/** The latest outcomes of one sound: "=" said right, "" left out, otherwise the sound heard. */
export interface SoundHistory {
  phone: string;
  recent: string[];
}

export const SOUND_HISTORY_LENGTH = 20;

/** The attempt's outcomes per sound, sorted by sound so two writers lock rows in the same order. */
export function outcomesBySound(sounds: AttemptToRecord['sounds'] = []): [string, string[]][] {
  const bySound = new Map<string, string[]>();
  for (const { expected, heard } of sounds) {
    const outcomes = bySound.get(expected) ?? [];
    outcomes.push(heard === expected ? '=' : heard);
    bySound.set(expected, outcomes);
  }
  return [...bySound].sort(([a], [b]) => (a < b ? -1 : 1));
}

export interface SessionToRecord {
  eventId: string;
  type: string;
  userId: string;
  sessionId: string;
  /** The calendar day of the ended session (Asia/Ho_Chi_Minh), `YYYY-MM-DD`. */
  day: string;
  minutes: number;
  durationSec: number;
  turnCount: number;
}

export interface ReportToRecord {
  eventId: string;
  type: string;
  userId: string;
  sessionId: string;
  wpm: number;
  /** Fallback calendar day (Asia/Ho_Chi_Minh) when `session.ended` has not been recorded yet. */
  day: string;
}

/** Fallback weight (seconds) if a `session.report_ready` arrives before `session.ended`. */
export const DEFAULT_WPM_WEIGHT_SEC = 60;

export interface DailyPracticeSummary {
  day: string;
  minutes: number;
  sessions: number;
}

/** `recorded`; `duplicate` (the event id was already handled); `skipped` (the learner is gone). */
export type RecordOutcome = 'recorded' | 'duplicate' | 'skipped';

/** Repository pattern for the pronunciation & session progress tables (features 008 + 010). */
export abstract class ProgressRepository {
  /** One transaction: the handled-event id, the day's running average and the group's latest. */
  abstract recordAttempt(attempt: AttemptToRecord): Promise<RecordOutcome>;
  /** One transaction: the handled-event id and the day's session minutes and count. */
  abstract recordSession(session: SessionToRecord): Promise<RecordOutcome>;
  /** One transaction: the handled-event id and duration-weighted speaking speed (WPM). */
  abstract recordReport(report: ReportToRecord): Promise<RecordOutcome>;
  /** Only this learner's sounds. */
  abstract readSounds(userId: string): Promise<SoundHistory[]>;
  /** Only this learner's rows; `today` is the day to report (`YYYY-MM-DD`). */
  abstract readProgress(userId: string, today: string): Promise<PronunciationProgress>;
  /** Practice minutes and finished sessions of `userId` on calendar day `day` (`YYYY-MM-DD`). */
  abstract readDailySummary(userId: string, day: string): Promise<DailyPracticeSummary>;
  /** Full 7- or 30-day progress dashboard overview for `userId` ending on `today`. */
  abstract readProgressOverview(
    userId: string,
    today: string,
    days: 7 | 30,
  ): Promise<LearnerProgress>;
}

const FOREIGN_KEY_VIOLATION = '23503';

/** True when the database refused a row because the learner no longer exists. */
function learnerIsGone(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  const meta = error.meta as { code?: string; driverAdapterError?: { cause?: { kind?: string } } };
  return (
    error.code === 'P2003' ||
    meta?.code === FOREIGN_KEY_VIOLATION ||
    meta?.driverAdapterError?.cause?.kind === 'ForeignKeyConstraintViolation' ||
    /foreign key|23503/i.test(error.message)
  );
}

/** Adapter pattern: ProgressRepository on the Prisma client. */
@Injectable()
export class PrismaProgressRepository extends ProgressRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  recordAttempt(attempt: AttemptToRecord): Promise<RecordOutcome> {
    const { userId, category, day, scores, occurredAt } = attempt;
    return this.recordEvent(attempt.eventId, attempt.type, async (tx) => {
      // One statement: the average and the count change together, so concurrent attempts add up.
      await tx.$executeRaw`
        INSERT INTO progress_daily (user_id, day, pron_attempts, pron_avg)
        VALUES (${userId}::uuid, ${day}::date, 1, ${scores.overall})
        ON CONFLICT (user_id, day) DO UPDATE SET
          pron_avg = (COALESCE(progress_daily.pron_avg, 0) * progress_daily.pron_attempts
                      + EXCLUDED.pron_avg) / (progress_daily.pron_attempts + 1),
          pron_attempts = progress_daily.pron_attempts + 1`;
      // The newest attempt wins: an older event delivered late never overwrites it.
      await tx.$executeRaw`
        INSERT INTO pronunciation_group_scores
          (user_id, category, overall, accuracy, fluency, prosody, scored_at)
        VALUES (${userId}::uuid, ${category}, ${scores.overall}, ${scores.accuracy},
                ${scores.fluency}, ${scores.prosody}, ${occurredAt})
        ON CONFLICT (user_id, category) DO UPDATE SET
          overall = EXCLUDED.overall, accuracy = EXCLUDED.accuracy,
          fluency = EXCLUDED.fluency, prosody = EXCLUDED.prosody,
          scored_at = EXCLUDED.scored_at
        WHERE pronunciation_group_scores.scored_at < EXCLUDED.scored_at`;
      // One statement per sound: append, then keep the newest 20.
      for (const [phone, outcomes] of outcomesBySound(attempt.sounds)) {
        await tx.$executeRaw`
          INSERT INTO pronunciation_sound_stats (user_id, phone, recent, updated_at)
          VALUES (${userId}::uuid, ${phone}, ${outcomes.slice(-SOUND_HISTORY_LENGTH)}::text[],
                  ${occurredAt})
          ON CONFLICT (user_id, phone) DO UPDATE SET
            recent = (pronunciation_sound_stats.recent || EXCLUDED.recent)[
              greatest(1, cardinality(pronunciation_sound_stats.recent || EXCLUDED.recent)
                          - ${SOUND_HISTORY_LENGTH - 1}::int):],
            updated_at = EXCLUDED.updated_at`;
      }
    });
  }

  readSounds(userId: string): Promise<SoundHistory[]> {
    return this.prisma.pronunciationSoundStat.findMany({
      where: { userId },
      orderBy: { phone: 'asc' },
      select: { phone: true, recent: true },
    });
  }

  recordSession(session: SessionToRecord): Promise<RecordOutcome> {
    const { userId, sessionId, day, minutes, durationSec, turnCount } = session;
    return this.recordEvent(session.eventId, session.type, async (tx) => {
      await tx.$executeRaw`
        INSERT INTO progress_daily (user_id, day, minutes, sessions)
        VALUES (${userId}::uuid, ${day}::date, ${minutes}, 1)
        ON CONFLICT (user_id, day) DO UPDATE SET
          minutes = progress_daily.minutes + EXCLUDED.minutes,
          sessions = progress_daily.sessions + 1`;
      await tx.$executeRaw`
        INSERT INTO session_progress_weights (session_id, user_id, day, duration_sec, turn_count)
        VALUES (${sessionId}::uuid, ${userId}::uuid, ${day}::date, ${durationSec}, ${turnCount})
        ON CONFLICT (session_id) DO UPDATE SET
          day = EXCLUDED.day,
          duration_sec = EXCLUDED.duration_sec,
          turn_count = EXCLUDED.turn_count`;
    });
  }

  recordReport(report: ReportToRecord): Promise<RecordOutcome> {
    const { userId, sessionId, wpm, day } = report;
    return this.recordEvent(report.eventId, report.type, async (tx) => {
      if (wpm <= 0) return;
      const meta = await tx.sessionProgressWeight.findUnique({ where: { sessionId } });
      const targetDay = meta ? meta.day.toISOString().slice(0, 10) : day;
      const weight = meta && meta.durationSec > 0 ? meta.durationSec : DEFAULT_WPM_WEIGHT_SEC;
      await tx.$executeRaw`
        INSERT INTO progress_daily (user_id, day, wpm_avg, wpm_weight)
        VALUES (${userId}::uuid, ${targetDay}::date, ${wpm}, ${weight})
        ON CONFLICT (user_id, day) DO UPDATE SET
          wpm_avg = (COALESCE(progress_daily.wpm_avg, 0) * progress_daily.wpm_weight
                     + EXCLUDED.wpm_avg * EXCLUDED.wpm_weight)
                    / (progress_daily.wpm_weight + EXCLUDED.wpm_weight),
          wpm_weight = progress_daily.wpm_weight + EXCLUDED.wpm_weight`;
    });
  }

  private async recordEvent(
    eventId: string,
    type: string,
    write: (tx: Prisma.TransactionClient) => Promise<void>,
  ): Promise<RecordOutcome> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const marked = await tx.processedEvent.createMany({
          data: [{ eventId, type }],
          skipDuplicates: true,
        });
        if (marked.count === 0) return 'duplicate';
        await write(tx);
        return 'recorded';
      });
    } catch (error) {
      if (learnerIsGone(error)) return 'skipped'; // the whole transaction was rolled back
      throw error;
    }
  }

  async readProgress(userId: string, today: string): Promise<PronunciationProgress> {
    // One snapshot: an attempt that is being recorded shows in both numbers or in neither.
    const [day, groups] = await this.prisma.$transaction(
      async (tx) => [
        await tx.progressDaily.findUnique({
          where: { userId_day: { userId, day: new Date(`${today}T00:00:00.000Z`) } },
        }),
        await tx.pronunciationGroupScore.findMany({
          where: { userId },
          orderBy: { category: 'asc' },
        }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return {
      today: { day: today, attempts: day?.pronAttempts ?? 0, average: day?.pronAvg ?? null },
      groups: groups.map((group) => ({
        category: group.category,
        overall: group.overall,
        accuracy: group.accuracy,
        fluency: group.fluency,
        prosody: group.prosody,
        scoredAt: group.scoredAt.toISOString(),
      })),
    };
  }

  async readDailySummary(userId: string, day: string): Promise<DailyPracticeSummary> {
    const row = await this.prisma.progressDaily.findUnique({
      where: { userId_day: { userId, day: new Date(`${day}T00:00:00.000Z`) } },
    });
    return { day, minutes: row?.minutes ?? 0, sessions: row?.sessions ?? 0 };
  }

  async readProgressOverview(
    userId: string,
    today: string,
    days: 7 | 30,
  ): Promise<LearnerProgress> {
    const startDay = shiftDay(today, -(days - 1));
    const [rows, practiced] = await this.prisma.$transaction(
      async (tx) => [
        await tx.progressDaily.findMany({
          where: {
            userId,
            day: {
              gte: new Date(`${startDay}T00:00:00.000Z`),
              lte: new Date(`${today}T00:00:00.000Z`),
            },
          },
          orderBy: { day: 'asc' },
        }),
        await tx.progressDaily.findMany({
          where: {
            userId,
            day: { lte: new Date(`${today}T00:00:00.000Z`) },
            OR: [{ sessions: { gt: 0 } }, { pronAttempts: { gt: 0 } }],
          },
          select: { day: true },
        }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return buildLearnerProgress({
      days,
      today,
      rows: rows.map((row) => ({
        day: row.day.toISOString().slice(0, 10),
        minutes: row.minutes,
        sessions: row.sessions,
        wpmAvg: row.wpmAvg,
        wpmWeight: row.wpmWeight,
        pronAttempts: row.pronAttempts,
        pronAvg: row.pronAvg,
      })),
      practicedDays: practiced.map((entry) => entry.day.toISOString().slice(0, 10)),
    });
  }
}
