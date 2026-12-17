import type { ImageProvider, ImageUsage } from '@echo-lingo/contracts';

import type { MediaStore } from '../store/media-store';

import { ImageLimitReached, ImageQuotaExhausted } from './image-searcher';

export interface ImageBudgetOptions {
  /** Real searches one learner may start per hour (FR-031). */
  perLearnerPerHour: number;
  /** Searches each service may answer per hour, set below the service's own limit (research R3). */
  providerHourlyLimit: Record<ImageProvider, number>;
  now?: () => Date;
}

const HOUR_MS = 3_600_000;
const THREE_DAYS_SEC = 3 * 24 * 3600;
const TWO_HOURS_SEC = 2 * 3600;

/**
 * The counters behind the photo allowance (FR-031, data-model.md media-svc keys `img:limit`,
 * `img:provider`, `img:quota`): each learner's searches of the hour, each service's searches of
 * the hour (the trigger of the fallback) and the day's figures (kept three days, for the demo and
 * the report). Only a real search is charged; a cache hit is only counted. User ids stay in keys
 * of the hour for two hours and are never logged.
 */
export class ImageBudget {
  private readonly now: () => Date;

  constructor(
    private readonly store: MediaStore,
    private readonly options: ImageBudgetOptions,
  ) {
    this.now = options.now ?? (() => new Date());
  }

  /** Charges one real search to the learner and to the day, or throws `ImageLimitReached`. */
  async chargeLearner(userId: string): Promise<void> {
    const used = await this.store.increment(
      `img:limit:${userId}:${this.hourKey()}`,
      1,
      TWO_HOURS_SEC,
    );
    if (used > this.options.perLearnerPerHour) {
      throw new ImageLimitReached(this.secondsToNextHour());
    }
    await this.store.increment(`img:quota:${this.dayKey()}:searches`, 1, THREE_DAYS_SEC);
  }

  /** Charges one call to a service, or throws `ImageQuotaExhausted` when its hour is used. */
  async chargeProvider(provider: ImageProvider): Promise<void> {
    const used = await this.store.increment(
      `img:provider:${provider}:${this.hourKey()}`,
      1,
      TWO_HOURS_SEC,
    );
    if (used > this.options.providerHourlyLimit[provider]) throw new ImageQuotaExhausted();
    await this.store.increment(`img:quota:${this.dayKey()}:${provider}`, 1, THREE_DAYS_SEC);
  }

  /** Counts a subject that was served from the cache (no charge). */
  async recordHit(): Promise<void> {
    await this.store.increment(`img:quota:${this.dayKey()}:hits`, 1, THREE_DAYS_SEC);
  }

  /** Today's figures (UTC day), for `GET /images/usage`. */
  async usage(): Promise<ImageUsage> {
    const day = this.dayKey();
    const [searches, cacheHits, unsplash, pexels] = await Promise.all([
      this.store.counter(`img:quota:${day}:searches`),
      this.store.counter(`img:quota:${day}:hits`),
      this.store.counter(`img:quota:${day}:unsplash`),
      this.store.counter(`img:quota:${day}:pexels`),
    ]);
    return { day: this.now().toISOString().slice(0, 10), searches, cacheHits, unsplash, pexels };
  }

  private dayKey(): string {
    return this.now().toISOString().slice(0, 10).replaceAll('-', '');
  }

  private hourKey(): string {
    return this.now().toISOString().slice(0, 13).replaceAll(/[-T]/g, '');
  }

  private secondsToNextHour(): number {
    return Math.max(1, Math.ceil((HOUR_MS - (this.now().getTime() % HOUR_MS)) / 1000));
  }
}
