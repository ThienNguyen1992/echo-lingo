import type { EventEnvelope } from '@echo-lingo/contracts';
import { ROUTING_KEYS } from '@echo-lingo/contracts';
import { EventSubscriber } from '@echo-lingo/nest-common/messaging';
import { Injectable } from '@nestjs/common';

import { ReviewImportService } from './review-import.service';

export const REVIEW_ITEMS_QUEUE = 'user-svc.session.review_items_ready';

/** Receives `session.review_items_ready` from conversation-svc on a durable DLQ-backed queue. */
@Injectable()
export class ReviewItemsConsumer {
  constructor(private readonly importer: ReviewImportService) {}

  @EventSubscriber({
    type: ROUTING_KEYS.SESSION_REVIEW_ITEMS_READY,
    queue: REVIEW_ITEMS_QUEUE,
  })
  async onReviewItemsReady(envelope: EventEnvelope<'session.review_items_ready'>): Promise<void> {
    await this.importer.importItems(envelope);
  }
}
