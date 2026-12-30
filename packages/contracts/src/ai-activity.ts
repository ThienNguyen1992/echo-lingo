import { z } from 'zod';

/** How one call of a language model ended; `stopped`: the learner pressed Stop or left. */
export const AiOutcome = z.enum([
  'ok',
  'rate_limited',
  'unavailable',
  'blocked',
  'timeout',
  'stopped',
]);
export type AiOutcome = z.infer<typeof AiOutcome>;

/** One call of a language model. Never what was said, nor by whom. */
export const AiCall = z.object({
  at: z.iso.datetime(),
  /** What the call was for: `reply`, `opener`, `correction_analysis`… */
  purpose: z.string().min(1),
  model: z.string().min(1),
  /** The second model, asked because the first one could not answer. */
  fallback: z.boolean(),
  outcome: AiOutcome,
  /** Until the first words of a reply, until the whole of another answer, or until it failed. */
  ms: z.int().nonnegative(),
});
export type AiCall = z.infer<typeof AiCall>;

/** `GET /api/ai/activity`: the last calls, newest first, since the service started. */
export const AiActivity = z.object({ since: z.iso.datetime(), calls: z.array(AiCall) });
export type AiActivity = z.infer<typeof AiActivity>;
