import { Global, Module } from '@nestjs/common';

import { OutboxPublisher, RabbitOutboxPublisher } from './outbox-publisher';
import { OutboxRelay } from './outbox-relay';

/**
 * RabbitMQ publishing for user-svc: the outbox relay sends `user.deleted` (feature 015). The
 * connection and `EventPublisher` come from the `MessagingModule` that `ProgressModule` already
 * registers globally, so the service keeps a single broker connection.
 */
@Global()
@Module({
  providers: [{ provide: OutboxPublisher, useClass: RabbitOutboxPublisher }, OutboxRelay],
  exports: [OutboxRelay],
})
export class EventsModule {}
