import { z } from 'zod';

/** data-model.md Component.name — every deployable component of the platform. */
export const COMPONENT_NAMES = [
  'web',
  'api-gateway',
  'user-svc',
  'conversation-svc',
  'media-svc',
  'speech-svc',
  'pronunciation-svc',
] as const;
export const ComponentName = z.enum(COMPONENT_NAMES);
export type ComponentName = z.infer<typeof ComponentName>;

/** data-model.md RequestContext.requestId — anything else is replaced by a new UUID at the gateway. */
export const REQUEST_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;
export const REQUEST_ID_HEADER = 'x-request-id';
export const RequestId = z.string().regex(REQUEST_ID_PATTERN);
export type RequestId = z.infer<typeof RequestId>;

/** Identifiers of learners, sessions, messages… are UUIDs. */
export const Uuid = z.uuid();
export type Uuid = z.infer<typeof Uuid>;

/**
 * The signed-in learner's id, set by the gateway from the verified access token (feature 002).
 * Any value sent by a client is dropped; services read it, never a user id from the URL or body.
 */
export const USER_ID_HEADER = 'x-user-id';

/** CEFR level of a learner (A1 … C2). */
export const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
export const CefrLevel = z.enum(CEFR_LEVELS);
export type CefrLevel = z.infer<typeof CefrLevel>;

/** Conversation modes: free talk, preset topic, the learner's own topic, image talk. */
export const CONVERSATION_MODES = ['free', 'topic', 'custom', 'image'] as const;
export const ConversationMode = z.enum(CONVERSATION_MODES);
export type ConversationMode = z.infer<typeof ConversationMode>;
