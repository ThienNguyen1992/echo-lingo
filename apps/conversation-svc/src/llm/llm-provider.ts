/**
 * The AI partner's language model behind one small interface (constitution Principle III, SD-17,
 * specs/003 research R4). Gemini and a scripted fake implement it; conversation code never sees
 * an SDK type.
 */

/** One earlier message of the conversation, in order. */
export interface ChatTurn {
  role: 'learner' | 'partner';
  text: string;
}

export interface LlmRequest {
  /** `opener`: the partner starts the conversation; `reply`: answer the last learner turn. */
  purpose: 'opener' | 'reply';
  /** Built by PromptBuilder: persona, level, correction, length and safety rules. */
  systemInstruction: string;
  /** Recent history ending with the learner turn to answer (empty for an opener). */
  history: ChatTurn[];
  /** For an opener: what the mode wants the partner to open with. */
  instruction?: string;
}

/** Token counts reported by the model, logged per turn (never the text). */
export interface LlmUsage {
  promptTokens?: number;
  outputTokens?: number;
  cachedTokens?: number;
}

export type LlmEvent =
  | { type: 'text'; text: string }
  | { type: 'done'; finishReason: 'stop' | 'max_tokens'; usage?: LlmUsage };

/** Why the model could not answer; mapped to CONVERSATION_ERROR_CODES by the turn pipeline. */
export type LlmErrorKind = 'rate_limited' | 'unavailable' | 'blocked';

export class LlmError extends Error {
  constructor(
    readonly kind: LlmErrorKind,
    message: string,
    readonly options: { retryAfterMs?: number; transient?: boolean; cause?: unknown } = {},
  ) {
    super(message, { cause: options.cause });
    this.name = 'LlmError';
  }

  /** Worth retrying (a short outage or a rate limit), as opposed to a refusal. */
  get transient(): boolean {
    return this.options.transient ?? false;
  }
}

/**
 * Streams the partner's reply as text pieces, then one `done`. Failures are thrown as `LlmError`.
 * When `signal` aborts, the stream ends early without an error; the caller checks the signal.
 */
export abstract class LlmProvider {
  abstract streamChat(request: LlmRequest, signal: AbortSignal): AsyncIterable<LlmEvent>;
}

/** Collects a whole stream (the opener is not streamed to the learner, research R9). */
export async function collectText(stream: AsyncIterable<LlmEvent>): Promise<string> {
  let text = '';
  for await (const event of stream) if (event.type === 'text') text += event.text;
  return text.trim();
}
