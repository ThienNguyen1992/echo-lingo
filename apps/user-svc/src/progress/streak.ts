import { dayOf, shiftDay } from './vietnam-day';

/**
 * Pure streak calculator (FB-14): counts consecutive Vietnam calendar days (`Asia/Ho_Chi_Minh`)
 * with practice up to `now`. If the learner has not practised today yet, an active streak ending
 * yesterday is still preserved.
 */
export function calculateStreak(
  practicedDays: Iterable<string>,
  now: Date | string = new Date(),
): number {
  const today = typeof now === 'string' ? now : dayOf(now);
  const days = new Set(practicedDays);
  let cursor = days.has(today) ? today : shiftDay(today, -1);
  let streak = 0;
  while (days.has(cursor)) {
    streak += 1;
    cursor = shiftDay(cursor, -1);
  }
  return streak;
}

/** Convenience wrapper when callers hold `Date` instants instead of `YYYY-MM-DD` strings. */
export function streakFromInstants(instants: Iterable<Date>, now: Date = new Date()): number {
  const days = Array.from(instants, (instant) => dayOf(instant));
  return calculateStreak(days, now);
}
