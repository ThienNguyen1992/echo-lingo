/**
 * Feature 009: the countdown of a guided session, outside React so `node --test` can load it. The
 * page never decides a stage; it only shows the time left, corrected by the service's clock.
 */

/** The part of a plan the clock needs. */
export interface ClockPlan {
  endsAt: string;
}

/** Service time minus page time, taken when `serverNow` arrived; add it to the page's clock. */
export function clockSkewMs(serverNow: string, receivedAtMs: number): number {
  const server = Date.parse(serverNow);
  return Number.isNaN(server) ? 0 : server - receivedAtMs;
}

/** Milliseconds left until the session ends by the service's clock; never below 0. */
export function remainingMs(plan: ClockPlan, skewMs: number, nowMs: number): number {
  return Math.max(0, Date.parse(plan.endsAt) - (nowMs + skewMs));
}

/** `m:ss` for the time left, rounded up so the clock reads 0:00 only when time is up. */
export function formatClock(ms: number): string {
  const total = Math.ceil(Math.max(0, ms) / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}
