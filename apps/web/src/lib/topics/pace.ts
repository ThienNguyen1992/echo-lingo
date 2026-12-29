const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** The day the topics left are done at `perWeek` topics a week, e.g. "14/02/2027"; null when none is left. */
export function finishDay(left: number, perWeek: number, today: Date): string | null {
  if (left <= 0) return null;
  const day = new Date(today.getTime() + Math.ceil(left / perWeek) * WEEK_MS);
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(day);
}
