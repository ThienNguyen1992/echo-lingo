import { z } from 'zod';

import { CefrLevel, ConversationMode, Uuid } from './common.js';
import { Correction, CorrectionsEvent } from './corrections.js';
import { DOCUMENT_ERROR_CODES } from './document.js';
import {
  IMAGE_LIMITS,
  IMAGE_UPLOAD_ERROR_CODES,
  ImageCard,
  ImagesEvent,
  ImageStep,
  ImageStoredTheme,
  ImageThemeChoice,
} from './image.js';
import {
  McEndedEvent,
  McStreamEvent,
  PartnerRole,
  SessionLengthMin,
  SessionPlan,
} from './session-plan.js';
import { SttWord } from './speech.js';
import { TargetWordCount, TopicKind, TopicSnapshot, UsedWord } from './topics.js';
import { VIDEO_LIMITS, VideoCard, VideosEvent, VideoTopic } from './video.js';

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

/** Modes a learner can start: free talk (003), library topic and own topic (005), Image talk (007). */
export const AVAILABLE_MODES = [
  'free',
  'topic',
  'custom',
  'image',
] as const satisfies readonly ConversationMode[];

/** Error codes added by feature 003 (on top of ERROR_CODES). */
export const CONVERSATION_ERROR_CODES = {
  SESSION_ENDED: 'SESSION_ENDED',
  REPLY_IN_PROGRESS: 'REPLY_IN_PROGRESS',
  LLM_UNAVAILABLE: 'LLM_UNAVAILABLE',
  LLM_RATE_LIMITED: 'LLM_RATE_LIMITED',
  LLM_BLOCKED: 'LLM_BLOCKED',
  // Feature 004 (voice-api.md "Limits and codes").
  STT_UNAVAILABLE: 'STT_UNAVAILABLE',
  AUDIO_TOO_LARGE: 'AUDIO_TOO_LARGE',
  AUDIO_INVALID: 'AUDIO_INVALID',
  // Feature 005 (topics-api.md "Error codes").
  TOPIC_REJECTED: 'TOPIC_REJECTED',
  TOPIC_LIMIT_REACHED: 'TOPIC_LIMIT_REACHED',
  // Feature 006 (rest-and-events.md §3): the follow-up question of this video was already made.
  FOLLOW_UP_DONE: 'FOLLOW_UP_DONE',
  // Feature 007 (rest-and-events.md §3): an uploaded photo was refused.
  ...IMAGE_UPLOAD_ERROR_CODES,
  // Feature 013 (rest-and-errors.md): attached document upload or extraction error.
  ...DOCUMENT_ERROR_CODES,
  // Feature 009 (rest-and-events.md §5): a host turn asked too early, and a session with no plan.
  MC_NOT_DUE: 'MC_NOT_DUE',
  MC_NOT_ACTIVE: 'MC_NOT_ACTIVE',
  // Feature 014 (contracts/rest-and-errors.md): learner has no active weakness when starting practice.
  NO_WEAKNESS: 'NO_WEAKNESS',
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

/** `POST /api/sessions` body: free talk, or a topic conversation with the topic to start (005). */
export const CreateSessionRequest = z.discriminatedUnion('mode', [
  z.strictObject({ mode: z.literal('free'), lengthMin: SessionLengthMin.optional() }),
  z.strictObject({
    mode: z.literal('topic'),
    topicId: Uuid,
    lengthMin: SessionLengthMin.optional(),
  }),
  z.strictObject({
    mode: z.literal('custom'),
    topicId: Uuid,
    lengthMin: SessionLengthMin.optional(),
  }),
  z.strictObject({
    mode: z.literal('image'),
    theme: ImageThemeChoice,
    lengthMin: SessionLengthMin.optional(),
  }),
]);
export type CreateSessionRequest = z.infer<typeof CreateSessionRequest>;

/** One stored message (data-model.md Message). */
export const Message = z.object({
  id: Uuid,
  seq: z.int().min(1),
  author: MessageAuthor,
  content: z.string().max(10_000),
  state: MessageState,
  createdAt: z.iso.datetime(),
  /** Feature 004: the learner's own recording can still be played (data-model.md Message.audio_key). */
  hasRecording: z.boolean().default(false),
  /** Feature 004: length of the speech (data-model.md Message.audio_duration_ms); null for typed text. */
  audioDurationMs: z.int().min(0).nullable().default(null),
  /** Feature 012: the correction cards shown for this learner message ([] when none, or a partner message). */
  corrections: z.array(Correction).default([]),
  /** Feature 006: the video cards under this partner message ([] when none). */
  videos: z.array(VideoCard).max(VIDEO_LIMITS.MAX_CARDS).default([]),
  /** Feature 006: the topic of the video this partner message offered, null when it offered none. */
  videoOffer: VideoTopic.nullable().default(null),
  /** Feature 007: the pictures of this message: stock photos under a partner message, an upload under a learner message ([] when none). */
  images: z.array(ImageCard).max(IMAGE_LIMITS.MAX_PER_REPLY).default([]),
  /** Feature 007: the Image talk step of a partner message (1 Describe … 4 Closing), null elsewhere. */
  imageStep: ImageStep.nullable().default(null),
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
  /** Feature 005: title and kind of the topic it was started with (null for free talk). */
  topicTitle: z.string().nullable().default(null),
  topicKind: TopicKind.nullable().default(null),
  /** Feature 005: target words used out of the total (null for free talk). */
  targetWords: TargetWordCount.nullable().default(null),
  /** Feature 007: the theme of an Image talk (a theme id or `own`), null for other modes. */
  imageTheme: ImageStoredTheme.nullable().default(null),
  /**
   * Feature 009: chosen length and the partner's role. conversation-svc always sends them (null for a
   * session from before the plan); optional so older mocks and payloads still parse.
   */
  lengthMin: SessionLengthMin.nullable().optional(),
  role: PartnerRole.nullable().optional(),
});
export type SessionSummary = z.infer<typeof SessionSummary>;

/** A session with all its messages by `seq`; `openerError` when the opener could not be made. */
export const SessionDetail = SessionSummary.extend({
  messages: z.array(Message),
  openerError: ConversationErrorCode.optional(),
  /** Feature 005: the scenario the conversation started with, and the target words used so far. */
  topic: TopicSnapshot.nullable().default(null),
  usedWords: z.array(UsedWord).default([]),
  /** Feature 009: the guided plan; null for a session from before it (no stages, no countdown). */
  plan: SessionPlan.nullable().optional(),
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

/** Internal `POST /sessions/:id/turns` body (gateway → conversation-svc). */
export const TurnRequest = z.strictObject({
  text: TurnText,
  /** Feature 004: false skips speech synthesis for this reply (default true). */
  voice: z.boolean().optional(),
  /** Feature 007: the learner pressed "Sang bước tiếp" (Image talk only; ignored elsewhere). */
  advanceStep: z.boolean().optional(),
});
export type TurnRequest = z.infer<typeof TurnRequest>;

/** Speech of one sentence; `audioBase64` is null when it could not be made (no audio for it). */
export const SentenceAudio = z.object({
  index: z.int().min(0),
  audioBase64: z.base64().nullable(),
  mime: z.string().regex(/^audio\//),
});
export type SentenceAudio = z.infer<typeof SentenceAudio>;

/** One NDJSON line of `GET /sessions/:id/messages/:messageId/speech` (replay of a partner reply). */
export const ReplaySentence = SentenceAudio.extend({ text: z.string() });
export type ReplaySentence = z.infer<typeof ReplaySentence>;

/** Not understood: a temporary "please say that again" notice (not stored, not a turn). */
export const RepeatNotice = z.object({
  text: z.string().min(1),
  audioBase64: z.base64().nullable(),
  mime: z.string().regex(/^audio\//),
  /** Consecutive not-understood turns; at 3 the phrase asks the learner to move closer or type. */
  attempts: z.int().min(1),
});
export type RepeatNotice = z.infer<typeof RepeatNotice>;

/** Events of the internal turn stream (SSE `event:` name → `data:` schema). */
export const TURN_STREAM_EVENTS = {
  TRANSCRIPT: 'transcript',
  ACCEPTED: 'accepted',
  DELTA: 'delta',
  SENTENCE: 'sentence',
  AUDIO: 'audio',
  REPEAT: 'repeat',
  /** Feature 005: target words the learner used for the first time in this turn. */
  VOCAB: 'vocab',
  /** Feature 012: the correction cards of this turn, once, after the last audio and before `done`. */
  CORRECTIONS: 'corrections',
  /** Feature 006: the video cards of this turn, once, when the search returned (before `done`). */
  VIDEOS: 'videos',
  /** Feature 007: the picture cards of this turn, once, as soon as they are found (before `done`). */
  IMAGES: 'images',
  /** Feature 009: the session plan after this turn, once, after the last audio and before `done`. */
  MC: 'mc',
  DONE: 'done',
  /** Feature 009: the closing reply ended the session; sent after `done`. */
  ENDED: 'ended',
  ERROR: 'error',
} as const;

export const TurnStreamPayloads = {
  [TURN_STREAM_EVENTS.TRANSCRIPT]: z.object({
    text: z.string(),
    durationMs: z.int().min(0),
    words: z.array(SttWord).optional(),
  }),
  [TURN_STREAM_EVENTS.ACCEPTED]: z.object({ learnerMessage: Message }),
  [TURN_STREAM_EVENTS.DELTA]: z.object({ text: z.string() }),
  [TURN_STREAM_EVENTS.SENTENCE]: z.object({ index: z.int().min(0), text: z.string() }),
  [TURN_STREAM_EVENTS.AUDIO]: SentenceAudio,
  [TURN_STREAM_EVENTS.REPEAT]: RepeatNotice,
  [TURN_STREAM_EVENTS.VOCAB]: z.object({ words: z.array(z.string().min(1)).min(1) }),
  [TURN_STREAM_EVENTS.CORRECTIONS]: CorrectionsEvent,
  [TURN_STREAM_EVENTS.VIDEOS]: VideosEvent,
  [TURN_STREAM_EVENTS.IMAGES]: ImagesEvent,
  [TURN_STREAM_EVENTS.MC]: McStreamEvent,
  [TURN_STREAM_EVENTS.DONE]: z.object({ message: Message, turnCount: z.int().min(0) }),
  [TURN_STREAM_EVENTS.ENDED]: McEndedEvent,
  [TURN_STREAM_EVENTS.ERROR]: z.object({ code: ConversationErrorCode, message: z.string() }),
} as const;

export const TurnStreamEvent = z.discriminatedUnion('event', [
  z.object({ event: z.literal('transcript'), data: TurnStreamPayloads.transcript }),
  z.object({ event: z.literal('accepted'), data: TurnStreamPayloads.accepted }),
  z.object({ event: z.literal('delta'), data: TurnStreamPayloads.delta }),
  z.object({ event: z.literal('sentence'), data: TurnStreamPayloads.sentence }),
  z.object({ event: z.literal('audio'), data: TurnStreamPayloads.audio }),
  z.object({ event: z.literal('repeat'), data: TurnStreamPayloads.repeat }),
  z.object({ event: z.literal('vocab'), data: TurnStreamPayloads.vocab }),
  z.object({ event: z.literal('corrections'), data: TurnStreamPayloads.corrections }),
  z.object({ event: z.literal('videos'), data: TurnStreamPayloads.videos }),
  z.object({ event: z.literal('images'), data: TurnStreamPayloads.images }),
  z.object({ event: z.literal('mc'), data: TurnStreamPayloads.mc }),
  z.object({ event: z.literal('done'), data: TurnStreamPayloads.done }),
  z.object({ event: z.literal('ended'), data: TurnStreamPayloads.ended }),
  z.object({ event: z.literal('error'), data: TurnStreamPayloads.error }),
]);
export type TurnStreamEvent = z.infer<typeof TurnStreamEvent>;

/**
 * `POST /sessions/:id/hint`: help for a learner who does not know how to answer, from the lightest to
 * the fullest. The web shows one level at a time, so the whole answer is read only when asked for.
 */
export const ReplyHint = z.object({
  words: z.array(z.string().trim().min(1).max(60)).min(1).max(8),
  phrase: z.string().trim().min(1).max(200),
  example: z.string().trim().min(1).max(400),
});
export type ReplyHint = z.infer<typeof ReplyHint>;

/**
 * `POST /sessions/:id/messages/:messageId/word-meaning`: one English word the learner tapped in a
 * partner message. The answer is a `ReportWord`, which `POST /sessions/:id/saved-words` takes back.
 */
export const WordMeaningRequest = z.object({
  word: z
    .string()
    .max(60)
    .regex(/^[A-Za-z]+(?:['’-][A-Za-z]+)*$/),
});
export type WordMeaningRequest = z.infer<typeof WordMeaningRequest>;
