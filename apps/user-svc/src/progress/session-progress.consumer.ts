import type { EventEnvelope } from '@echo-lingo/contracts';
import { ROUTING_KEYS } from '@echo-lingo/contracts';
import { EventSubscriber } from '@echo-lingo/nest-common/messaging';
import { Injectable } from '@nestjs/common';

import { ProgressService } from './progress.service';

export const SESSION_PROGRESS_QUEUE = 'user-svc.session.ended';

/** Receives `session.ended` from conversation-svc and accumulates daily practice minutes and counts. */
@Injectable()
export class SessionProgressConsumer {
  constructor(private readonly progress: ProgressService) {}

  @EventSubscriber({
    type: ROUTING_KEYS.SESSION_ENDED,
    queue: SESSION_PROGRESS_QUEUE,
  })
  onSessionEnded(envelope: EventEnvelope<'session.ended'>): Promise<unknown> {
    return this.progress.recordSession(envelope);
  }
}
