import type { DailyProgressEntry, LearnerProgress } from './progress.dto';
import { calculateStreak } from './streak';
import { recentDays } from './vietnam-day';

export interface DailyProgressRow {
  day: string;
  minutes: number;
  sessions: number;
  wpmAvg: number | null;
  wpmWeight: number;
  pronAttempts: number;
  pronAvg: number | null;
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

const roundOpt = (value: number | null): number | null => (value === null ? null : round2(value));

function toSeriesEntry(day: string, row: DailyProgressRow | undefined): DailyProgressEntry {
  if (!row) {
    return {
      day,
      minutes: 0,
      sessions: 0,
      wpmAvg: null,
      pronunciationAvg: null,
      pronunciationAttempts: 0,
    };
  }
  return {
    day,
    minutes: round2(row.minutes),
    sessions: row.sessions,
    wpmAvg: roundOpt(row.wpmAvg),
    pronunciationAvg: roundOpt(row.pronAvg),
    pronunciationAttempts: row.pronAttempts,
  };
}

function weightedAverage(
  rows: readonly DailyProgressRow[],
  valueOf: (row: DailyProgressRow) => number | null,
  weightOf: (row: DailyProgressRow) => number,
): number | null {
  let weightedSum = 0;
  let totalWeight = 0;
  for (const row of rows) {
    const value = valueOf(row);
    const weight = weightOf(row);
    if (value !== null && weight > 0) {
      weightedSum += value * weight;
      totalWeight += weight;
    }
  }
  return totalWeight > 0 ? round2(weightedSum / totalWeight) : null;
}

/** Shared projection for Postgres and InMemory repositories (FB-16). */
export function buildLearnerProgress(input: {
  days: 7 | 30;
  today: string;
  rows: readonly DailyProgressRow[];
  practicedDays: Iterable<string>;
}): LearnerProgress {
  const { days, today, rows, practicedDays } = input;
  const byDay = new Map(rows.map((row) => [row.day, row]));
  const totalMinutes = round2(rows.reduce((sum, row) => sum + row.minutes, 0));
  const totalSessions = rows.reduce((sum, row) => sum + row.sessions, 0);

  return {
    days,
    streak: calculateStreak(practicedDays, today),
    totalMinutes,
    totalSessions,
    wpmAvg: weightedAverage(
      rows,
      (row) => row.wpmAvg,
      (row) => row.wpmWeight,
    ),
    pronunciationAvg: weightedAverage(
      rows,
      (row) => row.pronAvg,
      (row) => row.pronAttempts,
    ),
    series: recentDays(today, days).map((day) => toSeriesEntry(day, byDay.get(day))),
  };
}
