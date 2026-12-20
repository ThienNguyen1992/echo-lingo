import { EventPublisher } from '@echo-lingo/nest-common/messaging';
import { Injectable } from '@nestjs/common';

/**
 * Where the outbox relay sends a stored envelope. The app uses RabbitMQ (`english.events`); tests
 * swap in a recorder, so the HTTP tests need no broker.
 */
export abstract class OutboxPublisher {
  /** Resolves once the broker accepted the event; throws when it did not. */
  abstract publish(envelope: unknown): Promise<void>;
}

/** Adapter pattern: OutboxPublisher on the shared EventPublisher (keeps the stored eventId). */
@Injectable()
export class RabbitOutboxPublisher extends OutboxPublisher {
  constructor(private readonly events: EventPublisher) {
    super();
  }

  async publish(envelope: unknown): Promise<void> {
    await this.events.publishEnvelope(envelope);
  }
}
