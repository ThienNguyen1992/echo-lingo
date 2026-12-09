import type {
  CefrLevel,
  ConversationMode,
  MessageAuthor,
  MessageErrorCode,
  MessageState,
  SessionStatus,
  SttWord,
} from '@echo-lingo/contracts';

/**
 * Rows of conversation_db as the rest of conversation-svc sees them (data-model.md). Plain data
 * with the shared contract types, so services never import the generated Prisma types.
 */

export interface SessionRecord {
  id: string;
  userId: string;
  mode: ConversationMode;
  status: SessionStatus;
  cefrLevel: CefrLevel;
  promptVersion: string;
  startedAt: Date;
  endedAt: Date | null;
  durationSec: number | null;
  turnCount: number;
}

export interface MessageRecord {
  id: string;
  sessionId: string;
  seq: number;
  author: MessageAuthor;
  content: string;
  state: MessageState;
  errorCode: MessageErrorCode | null;
  createdAt: Date;
  /** Feature 004 (data-model.md Message.audio_key): MinIO key of the learner's recording, when kept. */
  audioKey: string | null;
  /** Feature 004 (data-model.md Message.audio_duration_ms): length of the speech; null when typed. */
  audioDurationMs: number | null;
  /** Feature 004 (data-model.md Message.words): recognised words with times; null when typed. */
  words: SttWord[] | null;
}

export interface OutboxRecord {
  eventId: string;
  type: string;
  envelope: unknown;
  createdAt: Date;
  publishedAt: Date | null;
}
