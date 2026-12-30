import { UPLOAD_PLACEHOLDER } from '@echo-lingo/contracts';
import { Injectable, Logger } from '@nestjs/common';

import { questionBefore } from '../../corrections/answer-edit';
import { AnalysisFailed, MistakeAnalyser } from '../../corrections/mistake-analyser';
import { PolicyRegistry } from '../../corrections/policies/policy-registry';
import { withoutDelay } from '../../corrections/without-delay';
import { MistakeRepository } from '../../persistence/mistake.repository';
import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/**
 * Feature 012 (FR-008, FR-009, FR-026): right after the learner message is stored, starts the
 * analysis of its mistakes and goes on at once, so the partner's reply never waits for it. The
 * promise goes in `context.analysis`, which `DeliverCorrectionsStep` works from. Only its own time
 * limit ends the analysis: a stopped or failed reply does not, because the learner's message is
 * stored and its mistakes count (FR-006, FR-019). It never rejects: a failure becomes `{ ok: false }`
 * and the turn simply has no correction.
 *
 * Feature 016: the analysis first gets the rules the learner broke in other sessions; when they are late
 * or cannot be read, it runs without them.
 *
 * Nothing starts when the turn has no mode (profile unreadable) or the mode has no policy yet.
 * Logs the kind of failure only, never the learner's words (FR-028).
 */
@Injectable()
export class StartAnalysisStep extends TurnStep {
  readonly name = 'start-analysis';
  private readonly logger = new Logger(StartAnalysisStep.name);

  constructor(
    private readonly analyser: MistakeAnalyser,
    private readonly policies: PolicyRegistry,
    private readonly mistakes: MistakeRepository,
  ) {
    super();
  }

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    // A photo with no caption has no words of the learner to check (feature 007).
    const noWords = context.photoId !== undefined && context.input === UPLOAD_PLACEHOLDER;
    if (!noWords && context.learnerMessage && this.policies.find(context.correctionMode)) {
      const { learnerMessage, session, history } = context;
      const rules = this.mistakes.earlierRules(session.userId, session.id);
      context.analysis = withoutDelay(rules, [], this.logger)
        .then((earlier) =>
          this.analyser.analyse(
            learnerMessage.content,
            session.cefrLevel,
            earlier,
            questionBefore(history),
          ),
        )
        .then((analysis) => ({ ok: true as const, ...analysis }))
        .catch((error: unknown) => {
          const kind = error instanceof AnalysisFailed ? error.kind : 'unexpected';
          this.logger.warn(`no correction this turn: analysis ${kind}`);
          return { ok: false as const };
        });
    }
    await next();
  }
}
