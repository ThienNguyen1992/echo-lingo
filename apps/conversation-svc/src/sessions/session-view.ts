import type { Correction, Message, SessionDetail, SessionSummary } from '@echo-lingo/contracts';

import type {
  MessageRecord,
  MistakeRecord,
  SessionRecord,
  WordUseRecord,
} from '../persistence/records';

/** A recording is kept 30 days (bucket lifecycle rule, data-model.md Message.audio_key). */
export const RECORDING_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Stored rows → the shapes of contracts/conversation-api.md (dates as ISO strings). */

/** A saved mistake as a card; `said` is the learner's message it belongs to (feature 012). */
export function toCorrection(record: MistakeRecord, said: string): Correction {
  return {
    id: record.id,
    messageId: record.messageId,
    kind: record.kind,
    category: record.category,
    said,
    wrong: record.wrong,
    corrected: record.corrected,
    natural: record.natural,
    explanationVi: record.explanationVi,
    dismissed: record.dismissedAt !== null,
  };
}

export function toMessage(
  record: MessageRecord,
  now = new Date(),
  cards: readonly MistakeRecord[] = [],
): Message {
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
    corrections: cards.map((card) => toCorrection(card, record.content)),
    // Feature 006: filled from the stored cards and offer in phase 2 (T013) and phase 3 (T027).
    videos: [],
    videoOffer: null,
  };
}

export function toSummary(session: SessionRecord, usedWordCount = 0): SessionSummary {
  const targetWords = session.topicSnapshot
    ? { used: usedWordCount, total: session.topicSnapshot.targetWords.length }
    : null;
  return {
    id: session.id,
    mode: session.mode,
    status: session.status,
    cefrLevel: session.cefrLevel,
    startedAt: session.startedAt.toISOString(),
    endedAt: session.endedAt?.toISOString() ?? null,
    durationSec: session.durationSec,
    turnCount: session.turnCount,
    // Feature 005: filled for topic conversations; free talk has none.
    topicTitle: session.topicSnapshot?.title ?? null,
    topicKind: session.topicSnapshot?.kind ?? null,
    targetWords,
  };
}

export function toDetail(
  session: SessionRecord,
  messages: MessageRecord[],
  wordUses: WordUseRecord[] = [],
  cards: ReadonlyMap<string, MistakeRecord[]> = new Map(),
): SessionDetail {
  return {
    ...toSummary(session, wordUses.length),
    messages: messages.map((message) => toMessage(message, new Date(), cards.get(message.id))),
    topic: session.topicSnapshot,
    usedWords: wordUses.map(({ word, messageId }) => ({ word, messageId })),
  };
}
