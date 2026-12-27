import { z } from 'zod';

import { ConversationMode, Uuid } from '../common.js';
import { REPORT_LIMITS, ReviewItem } from '../report.js';

import { AnyEventEnvelope, eventEnvelope } from './envelope.js';

export * from './envelope.js';

/** Routing keys of the events that have a real consumer (SD-08, YAGNI). */
export const ROUTING_KEYS = {
  SESSION_ENDED: 'session.ended',
  SESSION_REPORT_READY: 'session.report_ready',
  SESSION_REPORT_REQUESTED: 'session.report_requested',
  SESSION_REVIEW_ITEMS_READY: 'session.review_items_ready',
  PRONUNCIATION_ASSESSED: 'pronunciation.assessed',
  USER_DELETED: 'user.deleted',
} as const;
export type EventType = (typeof ROUTING_KEYS)[keyof typeof ROUTING_KEYS];
export const EVENT_TYPES = Object.values(ROUTING_KEYS) as EventType[];

/** 0–100 score. */
const Score = z.number().min(0).max(100);

/** conversation-svc → ReportWorker, user-svc (practice minutes, streak). */
export const SessionEnded = z.strictObject({
  userId: Uuid,
  sessionId: Uuid,
  mode: ConversationMode,
  durationSec: z.int().min(0),
  turnCount: z.int().min(0),
});
export type SessionEnded = z.infer<typeof SessionEnded>;

/** conversation-svc → user-svc (averages), api-gateway (notify the browser). */
export const SessionReportReady = z.strictObject({
  userId: Uuid,
  sessionId: Uuid,
  /** Speaking speed, words per minute. */
  wpm: z.number().min(0),
  correctionCount: z.int().min(0),
  /** null when nothing was scored in the session. */
  pronunciationAvg: Score.nullable(),
});
export type SessionReportReady = z.infer<typeof SessionReportReady>;

/**
 * conversation-svc → ReportWorker: the learner pressed "Try again" on a report that could not be made
 * (feature 010, research R7). Not `session.ended` again: user-svc would count the session twice.
 */
export const SessionReportRequested = z.strictObject({
  userId: Uuid,
  sessionId: Uuid,
});
export type SessionReportRequested = z.infer<typeof SessionReportRequested>;

/**
 * conversation-svc → user-svc (spaced review): review items from a ready report (feature 011).
 * Published in the same transaction as `session.report_ready` only when `items` is non-empty, and
 * during a session with one item when the partner saves a word (`save_for_review`).
 */
export const SessionReviewItemsReady = z.strictObject({
  userId: Uuid,
  sessionId: Uuid,
  items: z.array(ReviewItem).min(1).max(REPORT_LIMITS.maxReviewItems),
});
export type SessionReviewItemsReady = z.infer<typeof SessionReviewItemsReady>;

/** pronunciation-svc → user-svc (pronunciation progress). */
export const PronunciationAssessed = z.strictObject({
  userId: Uuid,
  /** Practice category, e.g. `final-consonants`, `th-sounds`. */
  category: z.string().min(1),
  overall: Score,
  accuracy: Score,
  fluency: Score,
  prosody: Score,
  /**
   * Every sound of a practice sentence as it was heard, for the learner's sound map: no word, no
   * sentence, no audio. `heard: ""` is a sound left out. Absent in older events.
   */
  sounds: z
    .array(z.strictObject({ expected: z.string().min(1).max(4), heard: z.string().max(4) }))
    .max(300)
    .optional(),
});
export type PronunciationAssessed = z.infer<typeof PronunciationAssessed>;

/**
 * user-svc → conversation-svc (erase the learner's data), api-gateway (refuse old tokens at once):
 * the account was deleted (feature 015). Carries the learner id and nothing else (FR-011).
 */
export const UserDeleted = z.strictObject({ userId: Uuid });
export type UserDeleted = z.infer<typeof UserDeleted>;

/** Payload schema and current version of each event type. */
export const EVENT_PAYLOADS = {
  [ROUTING_KEYS.SESSION_ENDED]: { schema: SessionEnded, version: 1 },
  [ROUTING_KEYS.SESSION_REPORT_READY]: { schema: SessionReportReady, version: 1 },
  [ROUTING_KEYS.SESSION_REPORT_REQUESTED]: { schema: SessionReportRequested, version: 1 },
  [ROUTING_KEYS.SESSION_REVIEW_ITEMS_READY]: { schema: SessionReviewItemsReady, version: 1 },
  [ROUTING_KEYS.PRONUNCIATION_ASSESSED]: { schema: PronunciationAssessed, version: 1 },
  [ROUTING_KEYS.USER_DELETED]: { schema: UserDeleted, version: 1 },
} as const;

export type EventPayload<T extends EventType> = z.infer<(typeof EVENT_PAYLOADS)[T]['schema']>;
export interface EventEnvelope<T extends EventType = EventType> {
  eventId: string;
  type: T;
  version: number;
  occurredAt: string;
  requestId?: string;
  payload: EventPayload<T>;
}

/** Envelope schema of one event type (payload checked too). */
export function eventSchema<T extends EventType>(type: T) {
  return eventEnvelope(EVENT_PAYLOADS[type].schema).extend({ type: z.literal(type) });
}

/** Validates any incoming event: the envelope, then the payload of its `type`. Throws if invalid. */
export function parseEvent(data: unknown): EventEnvelope {
  const { type } = AnyEventEnvelope.parse(data);
  if (!(type in EVENT_PAYLOADS)) throw new Error(`Unknown event type: ${type}`);
  return eventSchema(type as EventType).parse(data) as EventEnvelope;
}

/** Builds a valid envelope for a payload (new eventId, current time, current version). */
export function createEnvelope<T extends EventType>(
  type: T,
  payload: EventPayload<T>,
  options: { requestId?: string; occurredAt?: Date } = {},
): EventEnvelope<T> {
  const envelope = {
    eventId: crypto.randomUUID(),
    type,
    version: EVENT_PAYLOADS[type].version,
    occurredAt: (options.occurredAt ?? new Date()).toISOString(),
    ...(options.requestId ? { requestId: options.requestId } : {}),
    payload,
  };
  return eventSchema(type).parse(envelope) as EventEnvelope<T>;
}
