import { MISTAKE_LIMITS } from '@echo-lingo/contracts';
import { Logger } from '@nestjs/common';
import { z } from 'zod';

import { quoted } from '../common/quote-data';
import { isMisspelled } from '../dictionary/en-vi-dictionary';
import type { StructuredLlm, StructuredRequest } from '../llm/structured-llm';
import type { PromptBundle } from '../prompts/prompt-bundle';

import { acceptableMistakes, normaliseText } from './analysis-schema';
import type { AnalysedMistake, Analysis } from './analysis-schema';
import { changesPerson, fitsQuestionOnly } from './answer-edit';
import type { GrammarChecker } from './grammar-checker';
import {
  ANSWER_PERSON_NOTE,
  ANSWER_TIME_NOTE,
  GRAMMAR_NOTES,
  OTHER_NOTE,
  possibleNotes,
  SPELLING_NOTE,
} from './grammar-notes';
import type { GrammarNote } from './grammar-notes';
import { sentenceEdits } from './sentence-edits';
import type { SentenceEdit } from './sentence-edits';

const SAID_MAX = MISTAKE_LIMITS.said.max;
const ENDS = /[.!?]$/;
const WORDING = ['word_choice', 'collocation'];

const Rewrite = z.object({ corrected: z.string() });
const Check = z.object({
  difference: z.string(),
  correct: z.enum(['only_A', 'only_B', 'both', 'neither']),
});
const Stays = z.object({ about: z.string(), answer: z.enum(['can_stay', 'must_change']) });
const choiceOf = (notes: string[]) =>
  z.object({
    change: z.string(),
    note: z.enum([...notes, 'other']),
    changesMeaning: z.boolean(),
  });

/**
 * A small local model is weak at finding, sorting and explaining mistakes in one answer: it misses some,
 * "corrects" right sentences and gives false reasons (docs/metrics.md). So its list only lends its more
 * natural wording, and small steps do the work: write the message again without mistakes, let code find the
 * changed places, ask of each place whether it was wrong, and choose the reason from notes written by a
 * person. A grammar model that is no language model gives a second opinion on the places: two models that make
 * different mistakes agree on a wrong card far less often. What only one of them finds is a doubt: words to look
 * at again, without a correction. "I go home." is right alone and wrong after "What did you do?": such mistakes are
 * looked for separately, with the question of the partner. A step that fails means fewer cards or a shorter reason, never a wrong one;
 * without the second opinion the first one decides.
 */
export class LocalReview {
  private readonly logger = new Logger(LocalReview.name);
  private readonly notePrompt: string;

  constructor(
    private readonly llm: StructuredLlm,
    private readonly bundle: PromptBundle,
    private readonly grammar: GrammarChecker,
    private readonly timeoutMs: number,
  ) {
    const notes = Object.entries<GrammarNote>(GRAMMAR_NOTES).map(
      ([id, { rule, example }]) => `- ${id}: ${rule} (${example})`,
    );
    this.notePrompt = bundle.part('correction-note').replace('{{notes}}', notes.join('\n'));
  }

  async review(message: string, listed: AnalysedMistake[], question?: string): Promise<Analysis> {
    const limit = AbortSignal.timeout(this.timeoutMs);
    const [rewritten, opinion, answers] = await Promise.all([
      this.ask(
        'correction_rewrite',
        this.bundle.part('correction-rewrite'),
        quoted(message),
        Rewrite,
        limit,
      ),
      this.grammar.check(message, limit),
      this.wrongAnswers(message, question, limit),
    ]);
    // Never from the list alone: it "corrects" right words, and the check below often agrees with it.
    const own = sentenceEdits(message, rewritten?.corrected ?? message);
    const possible = opinion ? sentenceEdits(message, opinion.possible) : own;
    const certain = opinion ? sentenceEdits(message, opinion.certain) : [];
    const edits = [...own, ...certain.filter((edit) => !own.some(changesAs(edit)))];
    const checked = await Promise.all(edits.map((edit) => this.isMistake(edit, limit)));
    const wrong = edits.filter((_, index) => checked[index]);
    const mistakes = withoutOverlap([
      ...wrong.filter((edit) => possible.some(touches(edit)) || certain.some(changesAs(edit))),
      ...answers,
    ]);
    const doubts = withoutOverlap(
      [...wrong, ...possible].filter((edit) => opinion && !mistakes.some(touches(edit))),
    );
    const cards = await Promise.all(
      mistakes.map(async (edit) => {
        const [reason, natural] = await Promise.all([
          answers.includes(edit)
            ? card(edit, changesPerson(edit) ? ANSWER_PERSON_NOTE : ANSWER_TIME_NOTE, false)
            : this.explained(edit, limit),
          this.natural(edit, listed, limit),
        ]);
        return { ...reason, natural };
      }),
    );
    return {
      mistakes: acceptableMistakes(message, cards),
      doubts: [...new Set(doubts.map((edit) => inContext(message, edit)))].filter(
        ({ length }) => length <= MISTAKE_LIMITS.wrong.max,
      ),
    };
  }

  /** Verbs in the wrong time and wrong persons that only the question shows; no other model can agree here, so two checks. */
  private async wrongAnswers(message: string, question: string | undefined, limit: AbortSignal) {
    if (!question) return [];
    const rewritten = await this.ask(
      'answer_rewrite',
      this.bundle.part('answer-rewrite'),
      `Question: ${quoted(question, SAID_MAX)}\nAnswer: ${quoted(message)}`,
      Rewrite,
      limit,
    );
    const edits = sentenceEdits(message, rewritten?.corrected ?? message).filter(fitsQuestionOnly);
    const wrong = await Promise.all(
      edits.map(async ({ wrong, right }) => {
        const [check, stays] = await Promise.all([
          this.ask(
            'answer_check',
            this.bundle.part('answer-check'),
            `PARTNER: ${quoted(question, SAID_MAX)}\nA: ${quoted(right.sentence, SAID_MAX)}\nB: ${quoted(wrong.sentence, SAID_MAX)}`,
            Check,
            limit,
          ),
          this.ask(
            'answer_stays',
            this.bundle.part('answer-stays'),
            `Question: ${quoted(question, SAID_MAX)}\nLearner: ${quoted(wrong.sentence, SAID_MAX)}\nChange: ${quoted(wrong.words)} → ${quoted(right.words)}`,
            Stays,
            limit,
          ),
        ]);
        return check?.correct === 'only_A' && stays?.answer === 'must_change';
      }),
    );
    return edits.filter((_, index) => wrong[index]);
  }

  private async isMistake(edit: SentenceEdit, limit: AbortSignal): Promise<boolean> {
    const answer = await this.ask(
      'correction_check',
      this.bundle.part('correction-check'),
      `A: ${quoted(edit.right.sentence, SAID_MAX)}\nB: ${quoted(edit.wrong.sentence, SAID_MAX)}`,
      Check,
      limit,
    );
    return answer?.correct === 'only_A';
  }

  /** The list's more natural sentence; the plain correction when that is only a part or has a mistake itself. */
  private async natural(edit: SentenceEdit, listed: AnalysedMistake[], limit: AbortSignal) {
    const { corrected } = edit;
    const natural = listed.find((item) => same(item, edit))?.natural.trim() ?? corrected;
    if (natural === corrected || (ENDS.test(corrected) && !ENDS.test(natural))) return corrected;
    const opinion = await this.grammar.check(natural, limit);
    const faulty = opinion && normaliseText(opinion.possible) !== normaliseText(natural);
    return faulty ? corrected : natural;
  }

  private async explained(edit: SentenceEdit, limit: AbortSignal) {
    const { wrong, right } = edit;
    if (isMisspelled(wrong.words)) return card(edit, SPELLING_NOTE, false);
    const answer = await this.ask(
      'correction_note',
      this.notePrompt,
      `WRONG: ${quoted(wrong.sentence, SAID_MAX)}\nRIGHT: ${quoted(right.sentence, SAID_MAX)}\nChanged: ${quoted(wrong.words)} → ${quoted(right.words)}`,
      choiceOf(possibleNotes(edit)),
      limit,
    );
    const notes: Record<string, GrammarNote | undefined> = GRAMMAR_NOTES;
    const note = notes[answer?.note ?? 'other'] ?? OTHER_NOTE;
    return card(edit, note, answer?.changesMeaning ?? false);
  }

  private async ask<T>(
    purpose: StructuredRequest['purpose'],
    systemInstruction: string,
    input: string,
    shape: z.ZodType<T>,
    limit: AbortSignal,
  ): Promise<T | undefined> {
    const jsonSchema = z.toJSONSchema(shape) as Record<string, unknown>;
    try {
      const request = { purpose, systemInstruction, input, jsonSchema };
      return shape.parse(await this.llm.generateObject(request, limit));
    } catch (error) {
      // The error kind only: the text of an error can quote the learner's message.
      const kind = error instanceof Error ? error.name : typeof error;
      this.logger.warn(`${purpose} gave no answer: ${kind}`);
      return undefined;
    }
  }
}

const touches = (a: SentenceEdit) => (b: SentenceEdit) => a.from <= b.to && b.from <= a.to;
const changesAs = (a: SentenceEdit) => (b: SentenceEdit) => a.corrected === b.corrected;
/** The words with their neighbours: "by" alone does not tell the learner which place is meant. */
const inContext = (message: string, { from, to }: SentenceEdit) =>
  message
    .trim()
    .split(/\s+/)
    .slice(Math.max(0, from - 1), to + 1)
    .join(' ')
    .replace(/[.,!?;:]+$/, '');

/** One card for one place: the first correction of it stays. */
const withoutOverlap = (edits: SentenceEdit[]) =>
  edits.filter((a, index) => !edits.slice(0, index).some((b) => a.from < b.to && b.from < a.to));

const card = (
  { wrong, right, corrected }: SentenceEdit,
  { category, rule, vi }: GrammarNote,
  changesMeaning: boolean,
) => ({
  wrong: wrong.words,
  corrected,
  explanationVi: `Dùng “${right.words}” thay cho “${wrong.words}”. ${vi}`
    .trim()
    .slice(0, MISTAKE_LIMITS.explanationVi.max),
  kind: WORDING.includes(category) ? 'wording' : 'grammar',
  category,
  rule,
  changesMeaning,
});

const same = (one: { corrected: string }, other: { corrected: string }) =>
  normaliseText(one.corrected) === normaliseText(other.corrected);
