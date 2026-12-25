import type { EventEnvelope } from '@echo-lingo/contracts';

/**
 * Remembers which events a consumer has already handled (Principle II: consumers are idempotent
 * by `eventId`, because RabbitMQ delivers at least once). Each service implements it on its own
 * database (e.g. a `processed_events` table with `event_id` as primary key) in later features.
 */
export interface ProcessedEventStore {
  /** Records the id; returns `false` when it was already recorded (atomic in real stores). */
  markProcessed(eventId: string, type: string): Promise<boolean>;
}

/** For tests and single-process use only — lost on restart. */
export class InMemoryProcessedEventStore implements ProcessedEventStore {
  private readonly seen = new Set<string>();

  async markProcessed(eventId: string): Promise<boolean> {
    if (this.seen.has(eventId)) return false;
    this.seen.add(eventId);
    return true;
  }
}

/** Runs `handler` once per eventId; a redelivered event is skipped. */
export async function handleOnce<E extends EventEnvelope>(
  store: ProcessedEventStore,
  envelope: E,
  handler: (envelope: E) => Promise<void> | void,
): Promise<'processed' | 'duplicate'> {
  if (!(await store.markProcessed(envelope.eventId, envelope.type))) return 'duplicate';
  await handler(envelope);
  return 'processed';
}
