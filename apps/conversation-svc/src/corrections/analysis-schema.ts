import {
  MAX_MISTAKES_PER_MESSAGE,
  MISTAKE_LIMITS,
  MistakeCategory,
  TEXT_MISTAKE_KINDS,
} from '@echo-lingo/contracts';
import { z } from 'zod';

import { isMostlyVietnamese } from '../common/vietnamese';

/**
 * What the model answers for one learner message (feature 012, research R3): the mistakes it
 * found, none when the message is fine. The texts keep the limits of data-model.md `Mistake.*`.
 * Kinds are only `grammar` and `wording`: a pronunciation mistake needs a pronunciation score,
 * never the text (FR-011).
 */
const text = ({ min, max }: { min: number; max: number }) => z.string().trim().min(min).max(max);

export const AnalysedMistake = z.object({
  /** The part of the message that is wrong, copied from it. */
  wrong: text(MISTAKE_LIMITS.wrong),
  /** The message with only this mistake fixed. */
  corrected: text(MISTAKE_LIMITS.corrected),
  /** A more natural way to say it, at or below the learner's level. */
  natural: text(MISTAKE_LIMITS.natural),
  /** Why, in Vietnamese. */
  explanationVi: text(MISTAKE_LIMITS.explanationVi),
  kind: z.enum(TEXT_MISTAKE_KINDS),
  category: MistakeCategory,
  /** Feature 016: name of the broken rule; a missing or bad one never loses the mistake. */
  rule: z.string().trim().min(2).max(80).nullable().catch(null),
  /** True when the mistake changes what the learner means. */
  changesMeaning: z.boolean(),
});
export type AnalysedMistake = z.infer<typeof AnalysedMistake>;

export const AnalysisAnswer = z.object({ mistakes: z.array(AnalysedMistake) });

/** The JSON Schema sent with the request (the model sees the shape, the code checks it again). */
export const ANALYSIS_JSON_SCHEMA = z.toJSONSchema(AnalysisAnswer) as Record<string, unknown>;

/** The answer as a list of items to check one by one: one bad item must not lose the good ones. */
export const AnalysisEnvelope = z.object({ mistakes: z.array(z.unknown()) });

/** Lower case, single spaces, no punctuation at the ends: what "the same text" means here. */
export function normaliseText(value: string): string {
  return value
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/^[\s.,!?;:"'“”‘’]+|[\s.,!?;:"'“”‘’]+$/g, '');
}

/**
 * Keeps the items that can be shown: the wrong part really is in the message, the correction
 * changes the message and is English, nobody repeats an item. Orders them by where the wrong part is, keeps at
 * most `MAX_MISTAKES_PER_MESSAGE` (research R3).
 */
export function acceptableMistakes(message: string, items: readonly unknown[]): AnalysedMistake[] {
  const haystack = normaliseText(message);
  const seen = new Set<string>();
  const kept: { item: AnalysedMistake; at: number }[] = [];
  for (const raw of items) {
    const parsed = AnalysedMistake.safeParse(raw);
    if (!parsed.success) continue;
    const item = parsed.data;
    const at = haystack.indexOf(normaliseText(item.wrong));
    if (at < 0 || normaliseText(item.corrected) === haystack) continue;
    if (isMostlyVietnamese(item.corrected)) continue;
    const key = `${normaliseText(item.wrong)}|${normaliseText(item.corrected)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push({ item, at });
  }
  kept.sort((a, b) => a.at - b.at);
  return kept.slice(0, MAX_MISTAKES_PER_MESSAGE).map(({ item }) => item);
}
