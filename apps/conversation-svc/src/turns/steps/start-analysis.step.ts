import { UPLOAD_PLACEHOLDER } from '@echo-lingo/contracts';
import { Injectable, Logger } from '@nestjs/common';

import { AnalysisFailed, MistakeAnalyser } from '../../corrections/mistake-analyser';
import { PolicyRegistry } from '../../corrections/policies/policy-registry';
import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/**
 * Feature 012 (FR-008, FR-009, FR-026): right after the learner message is stored, starts the
 * analysis of its mistakes and goes on at once, so the partner's reply never waits for it. The
 * promise goes in `context.analysis`; `DeliverCorrectionsStep` awaits it after the reply. The
 * analysis is aborted with the turn (Stop) and by its own time limit, and it never rejects: a
 * failure becomes `{ ok: false }` and the turn simply has no correction.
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
  ) {
    super();
  }

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    // A photo with no caption has no words of the learner to check (feature 007).
    const noWords = context.photoId !== undefined && context.input === UPLOAD_PLACEHOLDER;
    if (!noWords && context.learnerMessage && this.policies.find(context.correctionMode)) {
      context.analysis = this.analyser
        .analyse(context.learnerMessage.content, context.session.cefrLevel, context.signal)
        .then((mistakes) => ({ ok: true as const, mistakes }))
        .catch((error: unknown) => {
          const kind = error instanceof AnalysisFailed ? error.kind : 'unexpected';
          this.logger.warn(`no correction this turn: analysis ${kind}`);
          return { ok: false as const };
        });
    }
    await next();
  }
}
