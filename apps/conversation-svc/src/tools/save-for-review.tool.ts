import { createEnvelope, ReportWord, ROUTING_KEYS } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import { quoted } from '../common/quote-data';
import type { LlmToolDeclaration } from '../llm/llm-provider';
import { EventOutbox } from '../persistence/outbox.repository';
import { itemKey } from '../reports/review-items';

import { ConversationTool } from './conversation-tool';
import type { ToolContext, ToolOutcome } from './conversation-tool';

/**
 * `save_for_review(phrase, meaning_vi, example)`: the model puts one word or phrase into the learner's
 * spaced review. The card goes to user-svc with the event of feature 011 (`session.review_items_ready`)
 * through the outbox, so a broker that is down loses nothing. The key is the one the report gives the
 * same word, so the learner never gets two cards for it.
 *
 * Strategy pattern (https://refactoring.guru/design-patterns/strategy): a `ConversationTool` picked by
 * the turn step whenever the model calls `save_for_review`.
 */
@Injectable()
export class SaveForReviewTool extends ConversationTool {
  readonly declaration: LlmToolDeclaration = {
    name: 'save_for_review',
    description:
      'Saves one English word or phrase in the review list of the learner, with its meaning. Call it ' +
      'at most once in a reply.',
    parameters: {
      phrase: 'The English word or phrase, in its dictionary form (1 to 120 characters)',
      meaning_vi: 'Its meaning in Vietnamese, short (1 to 200 characters)',
      example: 'One short English example sentence with the phrase (1 to 300 characters)',
    },
  };

  constructor(private readonly outbox: EventOutbox) {
    super();
  }

  async execute(args: Record<string, unknown>, context: ToolContext): Promise<ToolOutcome> {
    const word = ReportWord.safeParse({
      phrase: args['phrase'],
      meaningVi: args['meaning_vi'],
      example: args['example'],
    });
    if (!word.success) return { result: { status: 'invalid' }, continueWithResult: true };
    const { phrase, meaningVi, example } = word.data;
    const envelope = createEnvelope(ROUTING_KEYS.SESSION_REVIEW_ITEMS_READY, {
      userId: context.userId,
      sessionId: context.sessionId,
      items: [
        {
          itemKey: itemKey('word', phrase),
          kind: 'word',
          group: 'vocabulary',
          prompt: phrase,
          answer: meaningVi,
          example,
        },
      ],
    });
    await this.outbox.add({ eventId: envelope.eventId, type: envelope.type, envelope });
    // Saved: the reply the model already wrote is complete. Only a failure needs another line.
    return { result: { status: 'ok', saved: quoted(phrase) }, continueWithResult: false };
  }
}
