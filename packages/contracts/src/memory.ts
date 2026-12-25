import { z } from 'zod';

import { Uuid } from './common.js';

/**
 * Learner memory (feature 016, contracts/rest-and-errors.md): lasting facts the learner told the
 * partner, shown to their owner only.
 */
export const MEMORY_KINDS = ['interest', 'work_study', 'goal', 'person', 'plan', 'other'] as const;
export const MemoryKind = z.enum(MEMORY_KINDS);
export type MemoryKind = z.infer<typeof MemoryKind>;

/** data-model.md `Memory.text`, and how many memories one learner keeps. */
export const MEMORY_TEXT_MAX = 160;
export const MAX_MEMORIES = 100;

export const MemoryItem = z.object({
  id: Uuid,
  kind: MemoryKind,
  /** The fact in simple English. */
  text: z.string().min(1).max(MEMORY_TEXT_MAX),
  /** The learner's message it came from, read from the message. */
  source: z.string(),
  sessionId: Uuid,
  /** When the learner last said it. */
  lastSeenAt: z.iso.datetime(),
});
export type MemoryItem = z.infer<typeof MemoryItem>;

/** `GET /memories`: newest first, no paging. */
export const MemoryList = z.object({ memories: z.array(MemoryItem).max(MAX_MEMORIES) });
export type MemoryList = z.infer<typeof MemoryList>;
