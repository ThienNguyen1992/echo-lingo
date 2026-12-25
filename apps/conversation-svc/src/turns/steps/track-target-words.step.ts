import type { TopicSnapshot } from '@echo-lingo/contracts';
import { Injectable, Logger } from '@nestjs/common';

import type { MessageRecord } from '../../persistence/records';
import { TargetWordMatcher } from '../../vocabulary/target-word-matcher';
import { WordUseRepository } from '../../vocabulary/word-use.repository';
import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/** Error kind only (never message text, words or topic titles, FR-027). */
function errorKind(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}

/**
 * Chain of Responsibility link (https://refactoring.guru/design-patterns/chain-of-responsibility)
 * right after `PersistLearnerMessageStep`: records newly used target words for topic sessions,
 * emits `vocab` with first-use words before the reply streams, and fills `context.unusedWords`
 * for the reply nudge (research R10, R11). Repository failures are logged by kind and never stop
 * the turn.
 */
@Injectable()
export class TrackTargetWordsStep extends TurnStep {
  readonly name = 'track-target-words';
  private readonly logger = new Logger(TrackTargetWordsStep.name);

  constructor(
    private readonly matcher: TargetWordMatcher,
    private readonly wordUses: WordUseRepository,
  ) {
    super();
  }

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    const snapshot = context.session.topicSnapshot;
    const message = context.learnerMessage;
    if (snapshot && message) {
      await this.track(context, snapshot, message);
    }
    await next();
  }

  private async track(
    context: TurnContext,
    snapshot: TopicSnapshot,
    message: MessageRecord,
  ): Promise<void> {
    const matched = this.matcher.match(message.content, snapshot.targetWords);
    try {
      if (matched.length > 0) {
        const newlyUsed = await this.wordUses.insertNew(
          context.session.id,
          matched.map((word) => ({ word, messageId: message.id })),
        );
        if (newlyUsed.length > 0) context.emit.vocab(newlyUsed);
      }
      const allUsed = await this.wordUses.listBySession(context.session.id);
      const usedSet = new Set(allUsed.map((use) => use.word));
      context.unusedWords = snapshot.targetWords
        .map((word) => word.text)
        .filter((word) => !usedSet.has(word));
    } catch (error) {
      // Unknown which words were used: send no nudge rather than list words already used.
      context.unusedWords = [];
      this.logger.warn(
        `word tracking failed for session ${context.session.id}: ${errorKind(error)}`,
      );
    }
  }
}
