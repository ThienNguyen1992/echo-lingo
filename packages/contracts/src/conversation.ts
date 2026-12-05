import { z } from 'zod';

import { CefrLevel, ConversationMode, Uuid } from './common.js';

/**
 * Conversation contracts (feature 003, specs/003-text-conversation/contracts/conversation-api.md
 * and data-model.md). Shared by conversation-svc, the gateway's socket relay and the web client.
 */

/** data-model.md Session.status. */
export const SESSION_STATUSES = ['open', 'ended'] as const;
export const SessionStatus = z.enum(SESSION_STATUSES);
export type SessionStatus = z.infer<typeof SessionStatus>;

/** data-model.md Message.author. */
export const MESSAGE_AUTHORS = ['learner', 'partner'] as const;
export const MessageAuthor = z.enum(MESSAGE_AUTHORS);
export type MessageAuthor = z.infer<typeof MessageAuthor>;

/** data-model.md Message.state. */
export const MESSAGE_STATES = ['complete', 'stopped', 'failed'] as const;
export const MessageState = z.enum(MESSAGE_STATES);
export type MessageState = z.infer<typeof MessageState>;

/** FR-003: a learner message has 1–1,000 characters after trimming. */
export const TURN_TEXT_MAX = 1000;
export const TurnText = z.string().trim().min(1).max(TURN_TEXT_MAX);

/** Modes a learner can start in this release (Free talk only; later features add theirs). */
export const AVAILABLE_MODES = ['free'] as const satisfies readonly ConversationMode[];

/** Error codes added by feature 003 (on top of ERROR_CODES). */
export const CONVERSATION_ERROR_CODES = {
  SESSION_ENDED: 'SESSION_ENDED',
  REPLY_IN_PROGRESS: 'REPLY_IN_PROGRESS',
  LLM_UNAVAILABLE: 'LLM_UNAVAILABLE',
  LLM_RATE_LIMITED: 'LLM_RATE_LIMITED',
  LLM_BLOCKED: 'LLM_BLOCKED',
} as const;
export type ConversationErrorCode =
  (typeof CONVERSATION_ERROR_CODES)[keyof typeof CONVERSATION_ERROR_CODES];
export const ConversationErrorCode = z.enum(
  Object.values(CONVERSATION_ERROR_CODES) as [ConversationErrorCode, ...ConversationErrorCode[]],
);

/** Why a partner message was stopped or failed (data-model.md Message.error_code). */
export const MessageErrorCode = z.enum([
  'CANCELLED',
  CONVERSATION_ERROR_CODES.LLM_UNAVAILABLE,
  CONVERSATION_ERROR_CODES.LLM_RATE_LIMITED,
  CONVERSATION_ERROR_CODES.LLM_BLOCKED,
]);
export type MessageErrorCode = z.infer<typeof MessageErrorCode>;

/** `POST /api/sessions` body. */
export const CreateSessionRequest = z.strictObject({ mode: ConversationMode });
export type CreateSessionRequest = z.infer<typeof CreateSessionRequest>;

/** One stored message (data-model.md Message). */
export const Message = z.object({
  id: Uuid,
  seq: z.int().min(1),
  author: MessageAuthor,
  content: z.string().max(10_000),
  state: MessageState,
  createdAt: z.iso.datetime(),
});
export type Message = z.infer<typeof Message>;

/** A session without its messages (History rows, end result). */
export const SessionSummary = z.object({
  id: Uuid,
  mode: ConversationMode,
  status: SessionStatus,
  cefrLevel: CefrLevel,
  startedAt: z.iso.datetime(),
  endedAt: z.iso.datetime().nullable(),
  durationSec: z.int().min(0).nullable(),
  turnCount: z.int().min(0),
});
export type SessionSummary = z.infer<typeof SessionSummary>;

/** A session with all its messages by `seq`; `openerError` when the opener could not be made. */
export const SessionDetail = SessionSummary.extend({
  messages: z.array(Message),
  openerError: ConversationErrorCode.optional(),
});
export type SessionDetail = z.infer<typeof SessionDetail>;

export const SESSION_PAGE_SIZE = 20;

/** `GET /api/sessions?page=` — newest first. */
export const SessionPage = z.object({
  items: z.array(SessionSummary),
  page: z.int().min(1),
  pageSize: z.literal(SESSION_PAGE_SIZE),
  total: z.int().min(0),
});
export type SessionPage = z.infer<typeof SessionPage>;

/** `page` query of `GET /sessions`. */
export const SessionPageQuery = z.object({ page: z.coerce.number().int().min(1).default(1) });

/** Internal `POST /sessions/:id/turns` body (gateway → conversation-svc). */
export const TurnRequest = z.strictObject({ text: TurnText });
export type TurnRequest = z.infer<typeof TurnRequest>;

/** Events of the internal turn stream (SSE `event:` name → `data:` schema). */
export const TURN_STREAM_EVENTS = {
  ACCEPTED: 'accepted',
  DELTA: 'delta',
  DONE: 'done',
  ERROR: 'error',
} as const;

export const TurnStreamPayloads = {
  [TURN_STREAM_EVENTS.ACCEPTED]: z.object({ learnerMessage: Message }),
  [TURN_STREAM_EVENTS.DELTA]: z.object({ text: z.string() }),
  [TURN_STREAM_EVENTS.DONE]: z.object({ message: Message, turnCount: z.int().min(0) }),
  [TURN_STREAM_EVENTS.ERROR]: z.object({ code: ConversationErrorCode, message: z.string() }),
} as const;

export const TurnStreamEvent = z.discriminatedUnion('event', [
  z.object({ event: z.literal('accepted'), data: TurnStreamPayloads.accepted }),
  z.object({ event: z.literal('delta'), data: TurnStreamPayloads.delta }),
  z.object({ event: z.literal('done'), data: TurnStreamPayloads.done }),
  z.object({ event: z.literal('error'), data: TurnStreamPayloads.error }),
]);
export type TurnStreamEvent = z.infer<typeof TurnStreamEvent>;
