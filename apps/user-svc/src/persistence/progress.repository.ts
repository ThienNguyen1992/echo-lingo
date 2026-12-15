import type { PronunciationProgress } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import { Prisma } from '../generated/prisma/client';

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
}

/** `recorded`; `duplicate` (the event id was already handled); `skipped` (the learner is gone). */
export type RecordOutcome = 'recorded' | 'duplicate' | 'skipped';

/** Repository pattern for the pronunciation progress tables (feature 008 data-model.md). */
export abstract class ProgressRepository {
  /** One transaction: the handled-event id, the day's running average and the group's latest. */
  abstract recordAttempt(attempt: AttemptToRecord): Promise<RecordOutcome>;
  /** Only this learner's rows; `today` is the day to report (`YYYY-MM-DD`). */
  abstract readProgress(userId: string, today: string): Promise<PronunciationProgress>;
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

  async recordAttempt(attempt: AttemptToRecord): Promise<RecordOutcome> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const marked = await tx.processedEvent.createMany({
          data: [{ eventId: attempt.eventId, type: attempt.type }],
          skipDuplicates: true,
        });
        if (marked.count === 0) return 'duplicate';
        const { userId, category, day, scores, occurredAt } = attempt;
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
}
