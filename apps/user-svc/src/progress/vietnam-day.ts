/** Learners are in Vietnam: a "day" starts at midnight there (feature 008 data-model.md). */
export const PROGRESS_TIME_ZONE = 'Asia/Ho_Chi_Minh';

const dayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: PROGRESS_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** `YYYY-MM-DD` of an instant in the learner's time zone (`Asia/Ho_Chi_Minh`). */
export function dayOf(instant: Date): string {
  return dayFormat.format(instant);
}

/** Midnight (`00:00:00.000+07:00`) at the start of `instant`'s Vietnam calendar day. */
export function startOfVietnamDay(instant: Date): Date {
  return new Date(`${dayOf(instant)}T00:00:00.000+07:00`);
}

/** Shifts a `YYYY-MM-DD` calendar date by `deltaDays` (handles month, year and leap boundaries). */
export function shiftDay(day: string, deltaDays: number): string {
  const [year = 1970, month = 1, date = 1] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date + deltaDays)).toISOString().slice(0, 10);
}

/** Inclusive list of `days` calendar dates ending on `today` (`YYYY-MM-DD`) in chronological order. */
export function recentDays(today: string, days: number): string[] {
  return Array.from({ length: days }, (_, index) => shiftDay(today, index - (days - 1)));
}
