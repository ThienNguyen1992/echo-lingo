import type { EventEnvelope } from '@echo-lingo/contracts';
import { EventSubscriber } from '@echo-lingo/nest-common/messaging';
import { Injectable, Logger } from '@nestjs/common';

import { ProgressService } from './progress.service';

export const PRONUNCIATION_QUEUE = 'user-svc.pronunciation.assessed';

/**
 * Feeds `pronunciation.assessed` into the learner's progress (contracts/progress-api.md). The
 * subscriber validates the message (an invalid one is dead-lettered); the repository counts an
 * event id once. A database error throws, so the broker dead-letters the message; a learner who
 * was deleted meanwhile is only logged. Nothing about the learner or the scores is logged.
 */
@Injectable()
export class PronunciationProgressConsumer {
  private readonly logger = new Logger(PronunciationProgressConsumer.name);

  constructor(private readonly progress: ProgressService) {}

  @EventSubscriber({ type: 'pronunciation.assessed', queue: PRONUNCIATION_QUEUE })
  async onAssessed(envelope: EventEnvelope<'pronunciation.assessed'>): Promise<void> {
    const outcome = await this.progress.record(envelope);
    this.logger.log({ eventId: envelope.eventId, outcome }, 'pronunciation attempt handled');
  }
}
