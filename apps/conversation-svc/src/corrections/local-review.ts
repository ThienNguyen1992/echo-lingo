import { MISTAKE_LIMITS } from '@echo-lingo/contracts';
import { Logger } from '@nestjs/common';
import { z } from 'zod';

import { quoted } from '../common/quote-data';
import type { StructuredLlm, StructuredRequest } from '../llm/structured-llm';
import type { PromptBundle } from '../prompts/prompt-bundle';

import { acceptableMistakes, normaliseText } from './analysis-schema';
import type { AnalysedMistake } from './analysis-schema';
import { GRAMMAR_NOTES, OTHER_NOTE, possibleNotes } from './grammar-notes';
import type { GrammarNote } from './grammar-notes';
import { sentenceEdits } from './sentence-edits';
import type { SentenceEdit } from './sentence-edits';

const SAID_MAX = MISTAKE_LIMITS.said.max;
const WORDING = ['word_choice', 'collocation'];

const Rewrite = z.object({ corrected: z.string() });
const Check = z.object({
  difference: z.string(),
  correct: z.enum(['only_A', 'only_B', 'both', 'neither']),
});
const choiceOf = (notes: string[]) =>
  z.object({
    change: z.string(),
    note: z.enum([...notes, 'other']),
    changesMeaning: z.boolean(),
  });

/**
 * A small local model is weak at finding, sorting and explaining mistakes in one answer: it misses some,
 * "corrects" right sentences and gives false reasons (docs/metrics.md). So its list is only a hint, and small
 * steps do the work: write the message again without mistakes, let code find the changed places, ask of each
 * place whether it was wrong, and choose the reason from notes written by a person. A step that fails means
 * fewer cards or a shorter reason, never a wrong one.
 */
export class LocalReview {
  private readonly logger = new Logger(LocalReview.name);
  private readonly notePrompt: string;

  constructor(
    private readonly llm: StructuredLlm,
    private readonly bundle: PromptBundle,
    private readonly timeoutMs: number,
  ) {
    const notes = Object.entries<GrammarNote>(GRAMMAR_NOTES).map(
      ([id, { rule, example }]) => `- ${id}: ${rule} (${example})`,
    );
    this.notePrompt = bundle.part('correction-note').replace('{{notes}}', notes.join('\n'));
  }

  async review(message: string, listed: AnalysedMistake[]): Promise<AnalysedMistake[]> {
    const limit = AbortSignal.timeout(this.timeoutMs);
    const rewritten = await this.ask(
      'correction_rewrite',
      this.bundle.part('correction-rewrite'),
      quoted(message),
      Rewrite,
      limit,
    );
    // The rewritten message is right more often than the list, so it comes first and wins below.
    const edits = [rewritten?.corrected ?? message, ...listed.map((item) => item.corrected)]
      .flatMap((sentence) => sentenceEdits(message, sentence))
      .filter((edit, index, all) => all.findIndex((other) => same(other, edit)) === index);
    const checked = await Promise.all(edits.map((edit) => this.isMistake(edit, limit)));
    const mistakes = edits
      .filter((_, index) => checked[index])
      .filter((edit, index, all) => !all.slice(0, index).some((other) => overlap(other, edit)));
    const cards = await Promise.all(
      mistakes.map(async (edit) => {
        const natural = listed.find((item) => same(item, edit))?.natural ?? edit.corrected;
        return { ...(await this.explained(edit, limit)), natural };
      }),
    );
    return acceptableMistakes(message, cards);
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

  private async explained(edit: SentenceEdit, limit: AbortSignal) {
    const { wrong, right, corrected } = edit;
    const answer = await this.ask(
      'correction_note',
      this.notePrompt,
      `WRONG: ${quoted(wrong.sentence, SAID_MAX)}\nRIGHT: ${quoted(right.sentence, SAID_MAX)}\nChanged: ${quoted(wrong.words)} → ${quoted(right.words)}`,
      choiceOf(possibleNotes(edit)),
      limit,
    );
    const notes: Record<string, GrammarNote | undefined> = GRAMMAR_NOTES;
    const { category, rule, vi } = notes[answer?.note ?? 'other'] ?? OTHER_NOTE;
    return {
      wrong: wrong.words,
      corrected,
      explanationVi: `Dùng “${right.words}” thay cho “${wrong.words}”. ${vi}`
        .trim()
        .slice(0, MISTAKE_LIMITS.explanationVi.max),
      kind: WORDING.includes(category) ? 'wording' : 'grammar',
      category,
      rule,
      changesMeaning: answer?.changesMeaning ?? false,
    };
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

const same = (one: { corrected: string }, other: { corrected: string }) =>
  normaliseText(one.corrected) === normaliseText(other.corrected);

const overlap = (one: SentenceEdit, other: SentenceEdit) =>
  one.from < other.to && other.from < one.to;
