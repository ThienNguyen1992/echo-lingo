import type { VideoUsage } from '@echo-lingo/contracts';

import type { MediaStore } from '../store/media-store';

import { UNITS_PER_SEARCH, VideoLimitReached, VideoQuotaExhausted } from './video-searcher';

export interface SearchBudgetOptions {
  /** Searches one learner may start per hour (FR-016). */
  perLearnerPerHour: number;
  /** Units of the day after which no new search starts. */
  dailyUnitLimit: number;
  now?: () => Date;
}

const HOUR_MS = 3_600_000;
const THREE_DAYS_SEC = 3 * 24 * 3600;
const TWO_HOURS_SEC = 2 * 3600;

/**
 * The counters behind the allowance (FR-016): the day's searches, units and cache hits (kept
 * three days, countable for the demo and the report) and each learner's searches of the hour.
 * Only a real search is charged; a cache hit costs nothing and is only counted. User ids stay in
 * Redis keys of the hour for two hours and are never logged.
 */
export class SearchBudget {
  private readonly now: () => Date;

  constructor(
    private readonly store: MediaStore,
    private readonly options: SearchBudgetOptions,
  ) {
    this.now = options.now ?? (() => new Date());
  }

  /**
   * Charges one real search to the learner and to the day, or throws: `VideoQuotaExhausted`
   * when the day's units would pass the limit, `VideoLimitReached` when the learner used their
   * hour. The day is checked first, so a learner is not charged for a search that cannot start.
   */
  async charge(userId: string): Promise<void> {
    const day = this.dayKey();
    if (
      (await this.store.counter(`media:quota:${day}:units`)) + UNITS_PER_SEARCH >
      this.options.dailyUnitLimit
    ) {
      throw new VideoQuotaExhausted();
    }
    const hourKey = `media:limit:${userId}:${this.hourKey()}`;
    const used = await this.store.increment(hourKey, 1, TWO_HOURS_SEC);
    if (used > this.options.perLearnerPerHour) {
      throw new VideoLimitReached(await this.secondsToNextHour());
    }
    await this.store.increment(`media:quota:${day}:units`, UNITS_PER_SEARCH, THREE_DAYS_SEC);
    await this.store.increment(`media:quota:${day}:searches`, 1, THREE_DAYS_SEC);
  }

  /** Counts a topic that was served from the cache (no charge). */
  async recordHit(): Promise<void> {
    await this.store.increment(`media:quota:${this.dayKey()}:hits`, 1, THREE_DAYS_SEC);
  }

  /** Today's figures (UTC day), for `GET /videos/usage`. */
  async usage(): Promise<VideoUsage> {
    const day = this.dayKey();
    const [searches, units, cacheHits] = await Promise.all([
      this.store.counter(`media:quota:${day}:searches`),
      this.store.counter(`media:quota:${day}:units`),
      this.store.counter(`media:quota:${day}:hits`),
    ]);
    return { day: this.now().toISOString().slice(0, 10), searches, units, cacheHits };
  }

  private dayKey(): string {
    return this.now().toISOString().slice(0, 10).replaceAll('-', '');
  }

  private hourKey(): string {
    return this.now().toISOString().slice(0, 13).replaceAll(/[-T]/g, '');
  }

  private async secondsToNextHour(): Promise<number> {
    const now = this.now().getTime();
    return Math.max(1, Math.ceil((HOUR_MS - (now % HOUR_MS)) / 1000));
  }
}
