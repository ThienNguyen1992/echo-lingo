import { z } from 'zod';

import { Uuid } from './common.js';

// Feature 012 (specs/012-correction-modes/data-model.md, contracts/rest-and-events.md): the three
// correction modes, the mistakes found in a learner's message and the cards shown for them.

/** How and when the partner corrects: never interrupt, only important mistakes, every mistake. */
export const CORRECTION_MODES = ['fluency_first', 'balanced', 'accuracy_first'] as const;
export const CorrectionMode = z.enum(CORRECTION_MODES);
export type CorrectionMode = z.infer<typeof CorrectionMode>;

/** Used when a learner has not chosen (FR-001). */
export const DEFAULT_CORRECTION_MODE: CorrectionMode = 'balanced';

/** What kind of mistake it is; `pronunciation` only exists when a pronunciation score does (FR-011). */
export const MISTAKE_KINDS = ['grammar', 'wording', 'pronunciation'] as const;
export const MistakeKind = z.enum(MISTAKE_KINDS);
export type MistakeKind = z.infer<typeof MistakeKind>;

/** The kinds the text analysis may produce: never `pronunciation` (research R3, R6). */
export const TEXT_MISTAKE_KINDS = ['grammar', 'wording'] as const satisfies readonly MistakeKind[];

/** Closed list used to decide "the same kind of mistake again" (research R3). */
export const MISTAKE_CATEGORIES = [
  'tense',
  'subject_verb_agreement',
  'article',
  'preposition',
  'word_order',
  'plural_noun',
  'pronoun',
  'word_choice',
  'collocation',
  'conjunction',
  'modal_verb',
  'comparison',
  'question_form',
  'other',
] as const;
export const MistakeCategory = z.enum(MISTAKE_CATEGORIES);
export type MistakeCategory = z.infer<typeof MistakeCategory>;

/** Length limits of the saved texts (data-model.md `Mistake.*`). */
export const MISTAKE_LIMITS = {
  said: { min: 1, max: 1000 },
  wrong: { min: 1, max: 300 },
  corrected: { min: 1, max: 1000 },
  natural: { min: 1, max: 1000 },
  explanationVi: { min: 1, max: 400 },
} as const;

/** Mistakes kept for one message, and cards shown for it per mode (spec FR-013, FR-014). */
export const MAX_MISTAKES_PER_MESSAGE = 5;
export const MAX_CARDS_ACCURACY_FIRST = 3;
export const MAX_DOUBTS_ACCURACY_FIRST = 2;

const text = ({ min, max }: { min: number; max: number }) => z.string().trim().min(min).max(max);

/** A correction card: the four lines of the learner's message plus what it is about. */
export const Correction = z.object({
  id: Uuid,
  messageId: Uuid,
  kind: MistakeKind,
  category: MistakeCategory,
  /** What the learner said: their message (copied from it, not stored with the mistake). */
  said: text(MISTAKE_LIMITS.said),
  /** The part of the message that is wrong (shown highlighted in `said`). */
  wrong: text(MISTAKE_LIMITS.wrong),
  /** The message with this one mistake fixed (English). */
  corrected: text(MISTAKE_LIMITS.corrected),
  /** A more natural way to say it (English). */
  natural: text(MISTAKE_LIMITS.natural),
  /** Why, in Vietnamese. */
  explanationVi: text(MISTAKE_LIMITS.explanationVi),
  /** The learner said "this is not a mistake". */
  dismissed: z.boolean(),
  /** Feature 016: the learner's latest mistake of an earlier session that broke the same rule. */
  earlier: z
    .object({
      said: text(MISTAKE_LIMITS.said),
      corrected: text(MISTAKE_LIMITS.corrected),
      at: z.iso.datetime(),
    })
    .optional(),
});
export type Correction = z.infer<typeof Correction>;

/** One saved mistake, whether or not a card was shown. */
export const Mistake = Correction.extend({
  changesMeaning: z.boolean(),
  cardShown: z.boolean(),
  /** The correction mode in force when the message was sent. */
  mode: CorrectionMode,
  createdAt: z.iso.datetime(),
});
export type Mistake = z.infer<typeof Mistake>;

/** `GET /sessions/:id/mistakes`: every mistake of a session, by message then position. */
export const MistakeList = z.object({
  sessionId: Uuid,
  mistakes: z.array(Mistake),
});
export type MistakeList = z.infer<typeof MistakeList>;

/**
 * Turn stream event `corrections`: the cards and doubts of this turn, at least one of them, as soon as they are
 * known and before `done`.
 */
export const CorrectionsEvent = z.object({
  messageId: Uuid,
  cards: z.array(Correction).max(MAX_CARDS_ACCURACY_FIRST),
  /** Mistakes saved without a card because of the per-message limit. */
  hiddenCount: z.int().min(0),
  /**
   * Words of the message to look at again: only one of two models finds them strange, so no correction is
   * given. Not saved, a reload does not bring them back.
   */
  doubts: z.array(text(MISTAKE_LIMITS.wrong)).max(MAX_DOUBTS_ACCURACY_FIRST).default([]),
});
export type CorrectionsEvent = z.infer<typeof CorrectionsEvent>;
