import { ROUTING_KEYS } from '@echo-lingo/contracts';
import type { EventEnvelope } from '@echo-lingo/contracts';
import { EventSubscriber } from '@echo-lingo/nest-common/messaging';
import { Injectable } from '@nestjs/common';

import { UserDataEraser } from './user-data.eraser';

export const USER_DELETED_QUEUE = 'conversation-svc.user.deleted';

/**
 * Observer pattern (https://refactoring.guru/design-patterns/observer): conversation-svc listens
 * to `user.deleted` from user-svc and erases its own data. A failure rejects the message without
 * requeue, so RabbitMQ moves it to the dead-letter queue (FR-008).
 */
@Injectable()
export class UserDeletedConsumer {
  constructor(private readonly eraser: UserDataEraser) {}

  @EventSubscriber({ type: ROUTING_KEYS.USER_DELETED, queue: USER_DELETED_QUEUE })
  onUserDeleted(envelope: EventEnvelope<'user.deleted'>): Promise<void> {
    return this.eraser.erase(envelope.payload.userId);
  }
}
