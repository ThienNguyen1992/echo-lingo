/** A stored event waiting for (or past) publication (data-model.md OutboxEvent). */
export interface OutboxRecord {
  eventId: string;
  type: string;
  envelope: unknown;
  createdAt: Date;
  publishedAt: Date | null;
}

/**
 * Repository pattern: what the relay needs from a service's outbox table. Each service implements it on
 * its own database and writes the rows in the same transaction as the change they describe.
 */
export abstract class OutboxRepository {
  /** Unpublished events, oldest first. */
  abstract pending(limit: number): Promise<OutboxRecord[]>;
  abstract markPublished(eventId: string, at: Date): Promise<void>;
}
