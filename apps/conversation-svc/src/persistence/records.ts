import type {
  CefrLevel,
  ConversationMode,
  MessageAuthor,
  MessageErrorCode,
  MessageState,
  SessionStatus,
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
}

export interface OutboxRecord {
  eventId: string;
  type: string;
  envelope: unknown;
  createdAt: Date;
  publishedAt: Date | null;
}
