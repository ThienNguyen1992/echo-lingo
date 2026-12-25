import { APP_CONFIG } from '@echo-lingo/nest-common';
import {
  MessagingModule,
  OutboxPublisher,
  RabbitOutboxPublisher,
  OutboxRelay,
} from '@echo-lingo/nest-common/messaging';
import { Global, Module } from '@nestjs/common';

import type { ConversationConfig } from '../config/env.schema';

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
