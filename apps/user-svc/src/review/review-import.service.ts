import type { EventEnvelope } from '@echo-lingo/contracts';
import { Injectable, Logger } from '@nestjs/common';

import type { CreateMissingResult } from './review-card.repository';
import { ReviewCardRepository } from './review-card.repository';

/**
 * Turns `session.review_items_ready` payloads into spaced-review flashcards idempotently.
 * Logs only ids and counts; never card text or learner identifiers (spec FR-017).
 */
@Injectable()
export class ReviewImportService {
  private readonly logger = new Logger(ReviewImportService.name);

  constructor(private readonly cards: ReviewCardRepository) {}

  async importItems(
    envelope: EventEnvelope<'session.review_items_ready'>,
  ): Promise<CreateMissingResult> {
    const { userId, sessionId, items } = envelope.payload;
    const result = await this.cards.createMissing(envelope.eventId, userId, sessionId, items);
    this.logger.log(
      { eventId: envelope.eventId, outcome: result.outcome, createdCount: result.createdCount },
      'review items imported',
    );
    return result;
  }
}
