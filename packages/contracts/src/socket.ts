import { z } from 'zod';

import { Uuid } from './common.js';
import { Message, RepeatNotice, SentenceAudio, TurnText } from './conversation.js';
import { CorrectionsEvent } from './corrections.js';
import { IMAGE_LIMITS, ImagesEvent, ImageUploadMime } from './image.js';
import { McAdvanceRequest, McStateEvent } from './session-plan.js';
import { AUDIO_MAX_BYTES, AudioMime } from './speech.js';
import { TargetWordCount } from './topics.js';
import { VideosEvent, VideoWatched } from './video.js';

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
  /** Feature 006: a video was watched to its end, or marked "Đã xem xong" after playing. */
  VIDEO_WATCHED: 'video:watched',
  /** Feature 007: the learner adds a photo (jpg, png or webp, at most 5 MB). */
  IMAGE_UPLOAD: 'image:upload',
} as const;

/** Events the gateway pushes to the browser (SD-10). */
export const SERVER_EVENTS = {
  /** Feature 003: the learner message was stored (shown in every tab of the session). */
  TURN_ACCEPTED: 'turn:accepted',
  TURN_TRANSCRIPT: 'turn:transcript',
  TURN_REPEAT: 'turn:repeat',
  REPLY_DELTA: 'reply:delta',
  REPLY_SENTENCE: 'reply:sentence',
  REPLY_AUDIO: 'reply:audio',
  REPLY_DONE: 'reply:done',
  /** Feature 006: 1–3 video cards, once per turn, before the model's line about them. */
  REPLY_VIDEOS: 'reply:videos',
  /** Feature 007: 1–3 picture cards, once per reply, as soon as they are found. */
  REPLY_IMAGES: 'reply:images',
  MC_STATE: 'mc:state',
  VOCAB_USED: 'vocab:used',
  /** Feature 012: correction cards for the learner message of this turn, before `reply:done`. */
  REPLY_CORRECTIONS: 'reply:corrections',
  REPORT_READY: 'report:ready',
  ERROR: 'error',
  SESSION_ENDED: 'session:ended',
} as const;

const SessionRef = z.object({ sessionId: Uuid });

/** Payload schema of each client → server event. */
export const ClientPayloads = {
  [CLIENT_EVENTS.SESSION_JOIN]: SessionRef,
  /** `voice: false` skips speech synthesis for this reply (default true). */
  /** `advanceStep: true` moves an Image talk to its next step at once (feature 007). */
  [CLIENT_EVENTS.TURN_TEXT]: SessionRef.extend({
    text: TurnText,
    voice: z.boolean().optional(),
    advanceStep: z.boolean().optional(),
  }),
  [CLIENT_EVENTS.TURN_AUDIO]: SessionRef.extend({
    audio: z
      .instanceof(ArrayBuffer)
      .refine((a) => a.byteLength >= 1 && a.byteLength <= AUDIO_MAX_BYTES, {
        error: 'audio must be 1 byte to 10 MB',
      }),
    mime: AudioMime,
    voice: z.boolean().optional(),
  }),
  [CLIENT_EVENTS.TURN_CANCEL]: SessionRef,
  [CLIENT_EVENTS.MC_ADVANCE]: McAdvanceRequest,
  [CLIENT_EVENTS.SESSION_END]: SessionRef,
  [CLIENT_EVENTS.VIDEO_WATCHED]: SessionRef.extend(VideoWatched.shape),
  [CLIENT_EVENTS.IMAGE_UPLOAD]: SessionRef.extend({
    image: z
      .instanceof(ArrayBuffer)
      .refine((a) => a.byteLength >= 1 && a.byteLength <= IMAGE_LIMITS.UPLOAD_MAX_BYTES, {
        error: 'image must be 1 byte to 5 MB',
      }),
    mime: ImageUploadMime,
    /** An optional line that goes with the photo. */
    text: TurnText.optional(),
    voice: z.boolean().optional(),
  }),
} as const;

/** Payload schema of each server → client event. */
export const ServerPayloads = {
  [SERVER_EVENTS.TURN_ACCEPTED]: z.object({ message: Message }),
  [SERVER_EVENTS.TURN_TRANSCRIPT]: z.object({ text: z.string() }),
  [SERVER_EVENTS.REPLY_DELTA]: SessionRef.extend({ text: z.string() }),
  [SERVER_EVENTS.TURN_REPEAT]: RepeatNotice,
  /** A complete sentence of the reply, sent before its audio (drives the subtitle highlight). */
  [SERVER_EVENTS.REPLY_SENTENCE]: z.object({ index: z.int().min(0), text: z.string() }),
  /** Speech of sentence `index`, in order; `audioBase64` null = no audio for that sentence. */
  [SERVER_EVENTS.REPLY_AUDIO]: SentenceAudio,
  /** Feature 003: `message` is null when the reply was stopped before any text. */
  [SERVER_EVENTS.REPLY_DONE]: SessionRef.extend({
    message: Message.nullable(),
    state: z.enum(['complete', 'stopped']),
    turnCount: z.int().min(0),
  }),
  [SERVER_EVENTS.REPLY_VIDEOS]: SessionRef.extend(VideosEvent.shape),
  [SERVER_EVENTS.REPLY_IMAGES]: SessionRef.extend(ImagesEvent.shape),
  /** Feature 009: the plan after a turn, a skip, or on joining (replaces the unused first shape). */
  [SERVER_EVENTS.MC_STATE]: McStateEvent,
  /** Feature 005: target words used for the first time, to every tab of the session. */
  [SERVER_EVENTS.VOCAB_USED]: SessionRef.extend({ words: z.array(z.string().min(1)).min(1) }),
  [SERVER_EVENTS.REPLY_CORRECTIONS]: SessionRef.extend(CorrectionsEvent.shape),
  [SERVER_EVENTS.REPORT_READY]: SessionRef,
  [SERVER_EVENTS.ERROR]: z.object({
    code: z.string(),
    message: z.string(),
    sessionId: Uuid.optional(),
  }),
  [SERVER_EVENTS.SESSION_ENDED]: SessionRef.extend({
    durationSec: z.int().min(0),
    turnCount: z.int().min(0),
    /** Feature 005: target words used out of the total (null for free talk). */
    targetWords: TargetWordCount.nullable().default(null),
  }),
} as const;

export type ClientEvent = (typeof CLIENT_EVENTS)[keyof typeof CLIENT_EVENTS];
export type ServerEvent = (typeof SERVER_EVENTS)[keyof typeof SERVER_EVENTS];
export type ClientPayload<E extends ClientEvent> = z.infer<(typeof ClientPayloads)[E]>;
export type ServerPayload<E extends ServerEvent> = z.infer<(typeof ServerPayloads)[E]>;
