import { ROUTING_KEYS } from '@echo-lingo/contracts';
import type { EventEnvelope } from '@echo-lingo/contracts';
import { EventSubscriber } from '@echo-lingo/nest-common/messaging';
import { Injectable } from '@nestjs/common';

import { DeletedUserStore } from './deleted-user.store';

export const DELETED_USER_QUEUE = 'api-gateway.user.deleted';

/**
 * Observer pattern (https://refactoring.guru/design-patterns/observer): when user-svc announces
 * `user.deleted`, mark the learner so the gateway refuses their access tokens at once. A store
 * failure throws, so the message is dead-lettered instead of silently dropped (FR-008).
 */
@Injectable()
export class DeletedUserConsumer {
  constructor(private readonly deleted: DeletedUserStore) {}

  @EventSubscriber({ type: ROUTING_KEYS.USER_DELETED, queue: DELETED_USER_QUEUE })
  onUserDeleted(envelope: EventEnvelope<'user.deleted'>): Promise<void> {
    return this.deleted.mark(envelope.payload.userId);
  }
}
