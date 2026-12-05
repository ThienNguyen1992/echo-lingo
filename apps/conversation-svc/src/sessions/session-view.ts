import type { Message, SessionDetail, SessionSummary } from '@echo-lingo/contracts';

import type { MessageRecord, SessionRecord } from '../persistence/records';

/** Stored rows → the shapes of contracts/conversation-api.md (dates as ISO strings). */

export function toMessage(record: MessageRecord): Message {
  return {
    id: record.id,
    seq: record.seq,
    author: record.author,
    content: record.content,
    state: record.state,
    createdAt: record.createdAt.toISOString(),
  };
}

export function toSummary(session: SessionRecord): SessionSummary {
  return {
    id: session.id,
    mode: session.mode,
    status: session.status,
    cefrLevel: session.cefrLevel,
    startedAt: session.startedAt.toISOString(),
    endedAt: session.endedAt?.toISOString() ?? null,
    durationSec: session.durationSec,
    turnCount: session.turnCount,
  };
}

export function toDetail(session: SessionRecord, messages: MessageRecord[]): SessionDetail {
  return { ...toSummary(session), messages: messages.map(toMessage) };
}
