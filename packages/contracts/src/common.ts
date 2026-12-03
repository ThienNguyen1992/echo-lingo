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
