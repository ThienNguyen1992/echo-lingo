import { z } from 'zod';

import { Uuid } from './common.js';
import { Message, TurnText } from './conversation.js';
import { ImageResult, VideoResult } from './media.js';

/** Socket.IO namespace of the conversation screen (SD-09, SD-10). */
export const SOCKET_NAMESPACE = '/conversation';

/** Events the browser sends (SD-10). */
export const CLIENT_EVENTS = {
  SESSION_JOIN: 'session:join',
  TURN_TEXT: 'turn:text',
  TURN_AUDIO: 'turn:audio',
  TURN_CANCEL: 'turn:cancel',
  MC_ADVANCE: 'mc:advance',
  SESSION_END: 'session:end',
} as const;

/** Events the gateway pushes to the browser (SD-10). */
export const SERVER_EVENTS = {
  /** Feature 003: the learner message was stored (shown in every tab of the session). */
  TURN_ACCEPTED: 'turn:accepted',
  TURN_TRANSCRIPT: 'turn:transcript',
  REPLY_DELTA: 'reply:delta',
  REPLY_SENTENCE: 'reply:sentence',
  REPLY_AUDIO: 'reply:audio',
  REPLY_DONE: 'reply:done',
  ATTACHMENT_VIDEO: 'attachment:video',
  ATTACHMENT_IMAGE: 'attachment:image',
  MC_STATE: 'mc:state',
  VOCAB_USED: 'vocab:used',
  REPORT_READY: 'report:ready',
  ERROR: 'error',
  SESSION_ENDED: 'session:ended',
} as const;

const SessionRef = z.object({ sessionId: Uuid });

/** Payload schema of each client → server event. */
export const ClientPayloads = {
  [CLIENT_EVENTS.SESSION_JOIN]: SessionRef,
  [CLIENT_EVENTS.TURN_TEXT]: SessionRef.extend({ text: TurnText }),
  [CLIENT_EVENTS.TURN_AUDIO]: SessionRef.extend({
    audio: z.instanceof(ArrayBuffer),
    mime: z.string().regex(/^audio\//),
  }),
  [CLIENT_EVENTS.TURN_CANCEL]: SessionRef,
  [CLIENT_EVENTS.MC_ADVANCE]: SessionRef,
  [CLIENT_EVENTS.SESSION_END]: SessionRef,
} as const;

/** Payload schema of each server → client event. */
export const ServerPayloads = {
  [SERVER_EVENTS.TURN_ACCEPTED]: z.object({ message: Message }),
  [SERVER_EVENTS.TURN_TRANSCRIPT]: z.object({ text: z.string() }),
  [SERVER_EVENTS.REPLY_DELTA]: SessionRef.extend({ text: z.string() }),
  [SERVER_EVENTS.REPLY_SENTENCE]: z.object({ index: z.int().min(0), text: z.string() }),
  [SERVER_EVENTS.REPLY_AUDIO]: z.object({
    index: z.int().min(0),
    audioBase64: z.base64(),
    mime: z.string().regex(/^audio\//),
  }),
  /** Feature 003: `message` is null when the reply was stopped before any text. */
  [SERVER_EVENTS.REPLY_DONE]: SessionRef.extend({
    message: Message.nullable(),
    state: z.enum(['complete', 'stopped']),
    turnCount: z.int().min(0),
  }),
  [SERVER_EVENTS.ATTACHMENT_VIDEO]: VideoResult,
  [SERVER_EVENTS.ATTACHMENT_IMAGE]: ImageResult,
  [SERVER_EVENTS.MC_STATE]: z.object({
    state: z.string(),
    step: z.int().min(0),
    totalSteps: z.int().min(1),
  }),
  [SERVER_EVENTS.VOCAB_USED]: z.object({ words: z.array(z.string()) }),
  [SERVER_EVENTS.REPORT_READY]: SessionRef,
  [SERVER_EVENTS.ERROR]: z.object({
    code: z.string(),
    message: z.string(),
    sessionId: Uuid.optional(),
  }),
  [SERVER_EVENTS.SESSION_ENDED]: SessionRef.extend({
    durationSec: z.int().min(0),
    turnCount: z.int().min(0),
  }),
} as const;

export type ClientEvent = (typeof CLIENT_EVENTS)[keyof typeof CLIENT_EVENTS];
export type ServerEvent = (typeof SERVER_EVENTS)[keyof typeof SERVER_EVENTS];
export type ClientPayload<E extends ClientEvent> = z.infer<(typeof ClientPayloads)[E]>;
export type ServerPayload<E extends ServerEvent> = z.infer<(typeof ServerPayloads)[E]>;
