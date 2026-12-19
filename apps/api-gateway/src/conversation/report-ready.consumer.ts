import type { EventEnvelope } from '@echo-lingo/contracts';
import { ROUTING_KEYS } from '@echo-lingo/contracts';
import { EventSubscriber } from '@echo-lingo/nest-common/messaging';
import { Injectable } from '@nestjs/common';

import { ConversationGateway } from './conversation.gateway';

export const REPORT_READY_QUEUE = 'api-gateway.session.report_ready';

/** Receives `session.report_ready` from conversation-svc and pushes `report:ready` to the learner's tabs. */
@Injectable()
export class ReportReadyConsumer {
  constructor(private readonly gateway: ConversationGateway) {}

  @EventSubscriber({
    type: ROUTING_KEYS.SESSION_REPORT_READY,
    queue: REPORT_READY_QUEUE,
  })
  onReportReady(envelope: EventEnvelope<'session.report_ready'>): void {
    const { userId, sessionId } = envelope.payload;
    this.gateway.notifyReportReady(userId, sessionId);
  }
}
