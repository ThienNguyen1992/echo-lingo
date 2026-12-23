import { Injectable, Logger } from '@nestjs/common';

import { PolicyRegistry } from '../../corrections/policies/policy-registry';
import { withoutDelay } from '../../corrections/without-delay';
import { MistakeRepository } from '../../persistence/mistake.repository';
import type { NewMistake } from '../../persistence/mistake.repository';
import type { SimilarMistake } from '../../persistence/records';
import { toCorrection } from '../../sessions/session-view';
import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/**
 * Feature 012 (FR-009, FR-013, FR-019): once the reply is written, waits for the analysis started
 * by `StartAnalysisStep` (it is bounded by its own time limit, so this is only the part of it the
 * reply did not cover), lets the learner's mode decide which mistakes get a card, saves every
 * mistake (with `cardShown`) and sends the cards as one `corrections` event.
 *
 * It sits before the reply is stored because that step sends `done`, and the cards must come
 * before it (contracts/rest-and-events.md). A stopped turn delivers nothing. Whatever goes wrong
 * here is logged without text and the turn goes on with no card: corrections never break a reply
 * (FR-026).
 *
 * Feature 016 (FR-019): each mistake is saved with the learner's latest mistake of another session that
 * broke the same rule, and its card shows it; a late or failed look-up only leaves that out.
 *
 * Chain of Responsibility (https://refactoring.guru/design-patterns/chain-of-responsibility):
 * one more step of the turn pipeline; it only knows the `TurnContext`, so the corrections need no
 * change in the steps around them.
 */
@Injectable()
export class DeliverCorrectionsStep extends TurnStep {
  readonly name = 'deliver-corrections';
  private readonly logger = new Logger(DeliverCorrectionsStep.name);

  constructor(
    private readonly policies: PolicyRegistry,
    private readonly mistakes: MistakeRepository,
  ) {
    super();
  }

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    try {
      await this.deliver(context);
    } catch (error) {
      this.logger.warn(
        `corrections not delivered: ${error instanceof Error ? error.name : 'error'}`,
      );
    }
    await next();
  }

  private async deliver(context: TurnContext): Promise<void> {
    const { analysis, learnerMessage: message, correctionMode: mode } = context;
    const policy = this.policies.find(mode);
    if (!analysis || !message || !mode || !policy || context.signal.aborted) return;
    const outcome = await analysis;
    if (!outcome.ok || outcome.mistakes.length === 0 || context.signal.aborted) return;

    const { id: sessionId, userId } = context.session;
    const rules = outcome.mistakes.flatMap(({ rule }) => rule ?? []);
    const [earlier, similar] = await Promise.all([
      this.mistakes.countCategoriesBefore(sessionId, message.seq),
      withoutDelay(
        this.mistakes.findSameRule(userId, sessionId, rules),
        new Map<string, SimilarMistake>(),
        this.logger,
      ),
    ]);
    const decision = policy.decide({ mistakes: outcome.mistakes, earlier });
    const rows: NewMistake[] = outcome.mistakes.map((mistake, position) => ({
      sessionId,
      messageId: message.id,
      position,
      kind: mistake.kind,
      category: mistake.category,
      changesMeaning: mistake.changesMeaning,
      wrong: mistake.wrong,
      corrected: mistake.corrected,
      natural: mistake.natural,
      explanationVi: mistake.explanationVi,
      mode,
      cardShown: decision.shown.includes(position),
      rule: mistake.rule,
      similarMistakeId: similar.get(mistake.rule ?? '')?.id ?? null,
    }));
    const saved = await this.mistakes.saveAll(rows);
    const cards = decision.shown
      .map((position) => saved.find((row) => row.position === position))
      .flatMap((row) => {
        if (!row) return [];
        const similarMistake = similar.get(row.rule ?? '');
        return [toCorrection({ ...row, similarMistake }, message.content)];
      });
    if (cards.length > 0) {
      context.emit.corrections({ messageId: message.id, cards, hiddenCount: decision.hiddenCount });
    }
  }
}
