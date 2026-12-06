import { APP_CONFIG } from '@echo-lingo/nest-common';
import { MessagingModule } from '@echo-lingo/nest-common/messaging';
import { Global, Module } from '@nestjs/common';

import type { ConversationConfig } from '../config/env.schema';

import { OutboxPublisher, RabbitOutboxPublisher } from './outbox-publisher';
import { OutboxRelay } from './outbox-relay';

/** RabbitMQ publishing for conversation-svc: the outbox relay sends `session.ended` (R10). */
@Global()
@Module({
  imports: [
    MessagingModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (config: ConversationConfig) => ({ url: config.RABBITMQ_URL }),
    }),
  ],
  providers: [{ provide: OutboxPublisher, useClass: RabbitOutboxPublisher }, OutboxRelay],
  exports: [OutboxRelay],
})
export class EventsModule {}
