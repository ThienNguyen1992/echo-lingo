import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import type { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';

import { OutboxPublisher } from './outbox-publisher';
import { OutboxRepository } from './outbox.repository';

export interface OutboxRelayOptions {
  /** How often pending events are looked for, besides the kick after each commit (ms). */
  intervalMs: number;
  /** Events read per round. */
  batchSize: number;
  now: () => Date;
}

export const OUTBOX_RELAY_OPTIONS = Symbol('OUTBOX_RELAY_OPTIONS');

const DEFAULTS: OutboxRelayOptions = { intervalMs: 5_000, batchSize: 50, now: () => new Date() };

/**
 * Transactional Outbox relay (https://microservices.io/patterns/data/transactional-outbox.html), shared by
 * every service that publishes events it must not lose (`session.ended`, `user.deleted`). The event is
 * written in the same transaction as the change; this relay publishes pending rows oldest first and
 * marks them published. When the broker fails, the row stays pending and the round stops (keeping the
 * order); the next round, every `intervalMs` or after the next commit, tries again. Delivery is at
 * least once: consumers drop duplicates by eventId or are idempotent.
 */
@Injectable()
export class OutboxRelay implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(OutboxRelay.name);
  private readonly options: OutboxRelayOptions;
  private timer: NodeJS.Timeout | undefined;
  private running: Promise<number> | undefined;
  private again = false;

  constructor(
    private readonly outbox: OutboxRepository,
    private readonly publisher: OutboxPublisher,
    @Optional() @Inject(OUTBOX_RELAY_OPTIONS) options: Partial<OutboxRelayOptions> = {},
  ) {
    this.options = { ...DEFAULTS, ...options };
  }

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => void this.kick(), this.options.intervalMs);
    this.timer.unref();
    void this.kick();
  }

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.timer);
    await this.running;
  }

  /**
   * Starts a round now (after a commit). A kick during a round runs one more round right after
   * it, so an event committed meanwhile is not left for the timer. Resolves with the number of
   * events published by the round(s) it waited for; never throws.
   */
  kick(): Promise<number> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.drain().finally(() => {
      this.running = undefined;
    });
    return this.running;
  }

  private async drain(): Promise<number> {
    let published = 0;
    do {
      this.again = false;
      published += await this.relayOnce();
    } while (this.again);
    return published;
  }

  /** One round: publishes pending events in order until one fails. */
  private async relayOnce(): Promise<number> {
    let published = 0;
    try {
      for (const row of await this.outbox.pending(this.options.batchSize)) {
        await this.publisher.publish(row.envelope);
        await this.outbox.markPublished(row.eventId, this.options.now());
        published += 1;
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(`outbox relay stopped, will retry: ${reason}`);
    }
    return published;
  }
}
