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

/**
 * A function the model may call (feature 006, SD-17). Every parameter is a required string; that is
 * all the two video tools need, and it maps to every provider's function declaration.
 */
export interface LlmToolDeclaration {
  name: string;
  /** When the model should call it: the model decides from the meaning of the conversation. */
  description: string;
  /** Parameter name → what it holds. Empty for a tool without arguments. */
  parameters: Record<string, string>;
}

/** A call the model made. `raw` is the provider's own record of the model's turn, kept to send back. */
export interface LlmToolCall {
  name: string;
  args: Record<string, unknown>;
  raw?: unknown;
}

/** What the tool answered, handed back so the model can write its line about it. */
export interface LlmToolResult {
  call: LlmToolCall;
  result: Record<string, unknown>;
}

/**
 * A picture the model looks at in this request (feature 007, research R5). The bytes are sent with
 * the request and kept nowhere by the model adapter; the label is how the model is told which
 * picture is which ("Picture 1 ...", "The learner's own photo"). A provider that cannot see
 * pictures ignores them.
 */
export interface LlmPicture {
  label: string;
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
  data: Uint8Array;
}

export interface LlmRequest {
  /** `opener`: the partner starts the conversation; `reply`: answer the last learner turn. */
  purpose: 'opener' | 'reply';
  /** Built by PromptBuilder: persona, level, correction, length and safety rules. */
  systemInstruction: string;
  /** Recent history ending with the learner turn to answer (empty for an opener). */
  history: ChatTurn[];
  /**
   * A reply only: a short note put under the last learner turn, where a small model still follows it. It
   * stays out of `history`, which holds what was said.
   */
  turnNote?: string;
  /** For an opener: what the mode wants the partner to open with. */
  instruction?: string;
  /** Functions the model may call in this reply (feature 006); a provider without support ignores them. */
  tools?: LlmToolDeclaration[];
  /** Set on the second request of a tool round: the call the model made and its result. */
  toolResult?: LlmToolResult;
  /**
   * Pictures the model should look at while answering (feature 007): added after the last learner
   * turn, or after the tool's answer in a tool round.
   */
  pictures?: LlmPicture[];
}

/** The conversation as the model gets it: the history, with the note under its last turn. */
export function turnsWithNote({ history, turnNote }: LlmRequest): ChatTurn[] {
  const last = history.at(-1);
  if (!turnNote || !last) return history;
  return [...history.slice(0, -1), { ...last, text: `${last.text}\n\n${turnNote}` }];
}

/** Token counts reported by the model, logged per turn (never the text). */
export interface LlmUsage {
  promptTokens?: number;
  outputTokens?: number;
  cachedTokens?: number;
}

export type LlmEvent =
  | { type: 'text'; text: string }
  /** The model calls a function instead of (or after some) text; at most one per stream, before `done`. */
  | { type: 'tool_call'; call: LlmToolCall }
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
