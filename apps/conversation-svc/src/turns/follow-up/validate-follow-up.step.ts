import { CONVERSATION_ERROR_CODES, VideoWatched } from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { Injectable } from '@nestjs/common';

import { MessageVideoRepository } from '../../persistence/message-video.repository';
import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/**
 * First step of a follow-up (feature 006, FR-019, FR-021): the card must be one of this learner's
 * own session and must not have had its follow-up yet. Refusals are thrown before the stream
 * opens, so the gateway gets them as JSON (404 NOT_FOUND, 409 FOLLOW_UP_DONE).
 *
 * Chain of Responsibility pattern (https://refactoring.guru/design-patterns/chain-of-responsibility):
 * the first of three steps of a follow-up; each does its own job and passes on, the reply steps
 * are untouched.
 */
@Injectable()
export class ValidateFollowUpStep extends TurnStep {
  readonly name = 'validate-follow-up';

  constructor(private readonly cards: MessageVideoRepository) {
    super();
  }

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    const request = VideoWatched.parse(context.body ?? {});
    const { session } = context;
    const card = await this.cards.findCard(
      session.userId,
      session.id,
      request.messageId,
      request.videoId,
    );
    if (!card) throw new ApiException(404, 'NOT_FOUND', 'No such video in this conversation');
    if (card.followedUpAt) {
      throw new ApiException(
        409,
        CONVERSATION_ERROR_CODES.FOLLOW_UP_DONE,
        'This video already had its question',
      );
    }
    context.followUp = card;
    context.voice = request.voice ?? true;
    await next();
  }
}
