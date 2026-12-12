import type { Message, SessionDetail, SessionSummary } from '@echo-lingo/contracts';

import type { MessageRecord, SessionRecord } from '../persistence/records';

/** A recording is kept 30 days (bucket lifecycle rule, data-model.md Message.audio_key). */
export const RECORDING_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Stored rows → the shapes of contracts/conversation-api.md (dates as ISO strings). */

export function toMessage(record: MessageRecord, now = new Date()): Message {
  return {
    id: record.id,
    seq: record.seq,
    author: record.author,
    content: record.content,
    state: record.state,
    createdAt: record.createdAt.toISOString(),
    hasRecording:
      record.audioKey !== null && now.getTime() - record.createdAt.getTime() < RECORDING_TTL_MS,
    audioDurationMs: record.audioDurationMs,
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
    // Feature 005: filled for topic conversations (phase 3 onwards); free talk has none.
    topicTitle: session.topicSnapshot?.title ?? null,
    topicKind: session.topicSnapshot?.kind ?? null,
    targetWords: null,
  };
}

export function toDetail(session: SessionRecord, messages: MessageRecord[]): SessionDetail {
  return {
    ...toSummary(session),
    messages: messages.map((message) => toMessage(message)),
    topic: session.topicSnapshot,
    usedWords: [],
  };
}
