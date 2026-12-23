import { Injectable } from '@nestjs/common';

import { Clock } from '../../mc/clock';
import { MessageImageRepository } from '../../persistence/message-image.repository';
import { MessageRepository } from '../../persistence/message.repository';
import { toMessage } from '../../sessions/session-view';
import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/** Stores the learner message (with speech length and words for a spoken turn, or the mark of a photo), then opens the stream with `accepted` (shown in every tab). */
@Injectable()
export class PersistLearnerMessageStep extends TurnStep {
  readonly name = 'persist-learner-message';

  constructor(
    private readonly messages: MessageRepository,
    private readonly imageCards: MessageImageRepository,
    private readonly clock: Clock,
  ) {
    super();
  }

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    context.learnerMessage = await this.messages.append(context.session.id, {
      author: 'learner',
      content: context.input,
      state: 'complete',
      // Spoken turn (feature 004): how long they spoke and the recognised words.
      ...(context.speechDurationMs !== undefined
        ? { audioDurationMs: context.speechDurationMs, words: context.words ?? null }
        : {}),
    });
    // Feature 007: a photo the learner added leaves only its mark here, never the bytes (SD-15).
    const marks = context.photoId
      ? await this.imageCards.saveAll([
          {
            kind: 'upload',
            id: context.photoId,
            messageId: context.learnerMessage.id,
            position: 0,
          },
        ])
      : [];
    context.emit.accepted(toMessage(context.learnerMessage, this.clock.now(), { images: marks }));
    await next();
  }
}
