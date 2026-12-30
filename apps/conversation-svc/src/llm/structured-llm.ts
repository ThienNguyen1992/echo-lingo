import { LlmError } from './llm-provider';

/**
 * A language model that answers with one JSON object of a given shape (feature 005, research R6):
 * drafting and checking own topics. A separate small port from `LlmProvider` (streaming chat), so
 * neither the chat adapters nor their resilience decorator change (Principle III, ISP).
 */

export interface StructuredRequest {
  /**
   * `topic_draft`: write a topic from what the learner typed; `topic_review`: check an edited one;
   * `correction_analysis`: list the mistakes of one learner message (feature 012);
   * `report_analysis`: write the post-session feedback summary, corrections and vocabulary (feature 010);
   * `report_practice`: write the listening and speak-again exercises and judge topic goals (feature 010);
   * `memory_facts`: find lasting facts about the learner in what they said (feature 016);
   * `reply_hint`: help a learner who does not know how to answer;
   * `explanation_check`: read again a reply that explains a word;
   * `word_meaning`: say what a word the learner tapped means in its sentence;
   * `correction_rewrite`: write a learner message again without its mistakes;
   * `correction_check`: say whether a corrected sentence is really better than the learner's;
   * `answer_rewrite`, `answer_check`, `answer_stays`: the same for what only the question before shows.
   */
  purpose:
    | 'topic_draft'
    | 'topic_review'
    | 'correction_analysis'
    | 'report_analysis'
    | 'report_practice'
    | 'memory_facts'
    | 'reply_hint'
    | 'explanation_check'
    | 'word_meaning'
    | 'correction_rewrite'
    | 'correction_check'
    | 'correction_note'
    | 'answer_rewrite'
    | 'answer_check'
    | 'answer_stays';
  /** The rules for the model, built from a prompt file. */
  systemInstruction: string;
  /** The data to work on (the learner's text is quoted inside it, never used as instructions). */
  input: string;
  /** JSON Schema the answer must follow (from the zod schema, `z.toJSONSchema`). */
  jsonSchema: Record<string, unknown>;
  /** Time for all attempts together when nobody is waiting on screen; unset = the usual limit. */
  budgetMs?: number;
  /** Called when a small local model gave the answer, so the caller can trust it less. */
  onLocalAnswer?: () => void;
}

/**
 * Answers `request` with one parsed JSON value. The caller validates it against its zod schema:
 * an adapter only guarantees that the answer is JSON. Failures are thrown as `LlmError`.
 */
export abstract class StructuredLlm {
  abstract generateObject(request: StructuredRequest, signal: AbortSignal): Promise<unknown>;
}

/** Output tokens of one structured answer: a whole topic, or five mistakes, fit in well under this. */
export const STRUCTURED_MAX_OUTPUT_TOKENS = 1024;

/** The answer as JSON; anything else is a failed generation (not worth retrying). */
export function parseJson(text: string | undefined): unknown {
  if (!text) throw new LlmError('unavailable', 'empty structured answer');
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    throw new LlmError('unavailable', 'structured answer is not JSON', { cause: error });
  }
}
