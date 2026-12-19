import type { EventEnvelope } from '@echo-lingo/contracts';
import { ROUTING_KEYS } from '@echo-lingo/contracts';
import { EventSubscriber } from '@echo-lingo/nest-common/messaging';
import { Injectable } from '@nestjs/common';

import { ProgressService } from './progress.service';

export const REPORT_PROGRESS_QUEUE = 'user-svc.session.report_ready';

/** Receives `session.report_ready` and updates the learner's duration-weighted speaking speed. */
@Injectable()
export class ReportProgressConsumer {
  constructor(private readonly progress: ProgressService) {}

  @EventSubscriber({
    type: ROUTING_KEYS.SESSION_REPORT_READY,
    queue: REPORT_PROGRESS_QUEUE,
  })
  onReportReady(envelope: EventEnvelope<'session.report_ready'>): Promise<unknown> {
    return this.progress.recordReport(envelope);
  }
}
