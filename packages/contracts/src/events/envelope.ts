import { z } from 'zod';

import { RequestId } from '../common.js';

/** The topic exchange every event is published on, and its dead-letter exchange (SD-08). */
export const EVENTS_EXCHANGE = 'english.events';
export const EVENTS_DLX = 'english.events.dlx';
export const EVENTS_DEAD_QUEUE = 'english.events.dead';

/** data-model.md EventEnvelope.type: dotted lowercase routing key, e.g. `session.report_ready`. */
export const EVENT_TYPE_PATTERN = /^[a-z]+(\.[a-z_]+)+$/;

/**
 * data-model.md EventEnvelope<T> (contracts/event-envelope.schema.json): the wrapper of every
 * event. Strict — an unknown or renamed field is an error, in TypeScript and in Python.
 */
export function eventEnvelope<P extends z.ZodType>(payload: P) {
  return z.strictObject({
    /** Unique per event; consumers drop duplicates by it (Principle II). */
    eventId: z.uuid(),
    type: z.string().regex(EVENT_TYPE_PATTERN),
    /** Bumped on a breaking payload change. */
    version: z.int().min(1),
    occurredAt: z.iso.datetime({ offset: true }),
    /** Correlation with the request that caused the event (US3). */
    requestId: RequestId.optional(),
    payload,
  });
}

/** Any envelope, payload not checked (used to read `type` before choosing the payload schema). */
export const AnyEventEnvelope = eventEnvelope(z.record(z.string(), z.unknown()));
export type AnyEventEnvelope = z.infer<typeof AnyEventEnvelope>;
