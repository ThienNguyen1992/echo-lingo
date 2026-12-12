import { ApiError, FinishReason, GoogleGenAI } from '@google/genai';
import type { Content, GenerateContentParameters, GenerateContentResponse } from '@google/genai';
import { Logger } from '@nestjs/common';

import { LlmError, LlmProvider } from './llm-provider';
import type { ChatTurn, LlmEvent, LlmRequest, LlmUsage } from './llm-provider';

/** The one SDK call the adapter needs (lets the tests replace the SDK). */
export interface GeminiModels {
  generateContentStream(
    params: GenerateContentParameters,
  ): Promise<AsyncGenerator<GenerateContentResponse>>;
}

export interface GeminiOptions {
  model: string;
  maxOutputTokens: number;
}

/** Finish reasons that mean the model refused to write the reply. */
export const BLOCKED: ReadonlySet<string> = new Set([
  FinishReason.SAFETY,
  FinishReason.RECITATION,
  FinishReason.BLOCKLIST,
  FinishReason.PROHIBITED_CONTENT,
  FinishReason.SPII,
]);

/**
 * Adapter pattern (https://refactoring.guru/design-patterns/adapter): Gemini's streaming API
 * (`models.generateContentStream`) behind `LlmProvider` (research R4). Learner turns are `user`,
 * partner turns `model`; consecutive turns of one side are joined, and a conversation that starts
 * with the partner's opener gets a short `user` turn first, as the API expects. Thinking is off
 * on Flash models (a short chat reply needs none, and it costs latency). Token counts are logged,
 * never the text.
 */
export class GeminiProvider extends LlmProvider {
  private readonly logger = new Logger(GeminiProvider.name);

  constructor(
    private readonly models: GeminiModels,
    private readonly options: GeminiOptions,
  ) {
    super();
  }

  static create(apiKey: string, options: GeminiOptions): GeminiProvider {
    return new GeminiProvider(new GoogleGenAI({ apiKey }).models, options);
  }

  async *streamChat(request: LlmRequest, signal: AbortSignal): AsyncIterable<LlmEvent> {
    const state: StreamState = {};
    try {
      const stream = await this.models.generateContentStream(this.params(request, signal));
      for await (const chunk of stream) {
        if (signal.aborted) return;
        const text = readChunk(chunk, state);
        if (text) yield { type: 'text', text };
      }
    } catch (error) {
      if (signal.aborted) return;
      throw toLlmError(error);
    }
    this.logger.log(`gemini ${request.purpose}: ${describeUsage(state)}`);
    yield {
      type: 'done',
      finishReason: state.finishReason === FinishReason.MAX_TOKENS ? 'max_tokens' : 'stop',
      usage: state.usage,
    };
  }

  private params(request: LlmRequest, signal: AbortSignal): GenerateContentParameters {
    const turns: ChatTurn[] =
      request.purpose === 'opener'
        ? [{ role: 'learner', text: request.instruction ?? 'Start the conversation.' }]
        : request.history;
    return {
      model: this.options.model,
      contents: toContents(turns),
      config: {
        systemInstruction: request.systemInstruction,
        maxOutputTokens: this.options.maxOutputTokens,
        abortSignal: signal,
        ...(this.options.model.includes('flash') ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
      },
    };
  }
}

/** Gemini contents: alternating `user` / `model`, starting with `user`. */
export function toContents(turns: ChatTurn[]): Content[] {
  const contents: Content[] = [];
  for (const turn of turns) {
    const role = turn.role === 'learner' ? 'user' : 'model';
    const last = contents.at(-1);
    if (last?.role === role) last.parts?.push({ text: turn.text });
    else contents.push({ role, parts: [{ text: turn.text }] });
  }
  if (contents[0]?.role === 'model') {
    contents.unshift({ role: 'user', parts: [{ text: '(The learner joins the conversation.)' }] });
  }
  return contents;
}

interface StreamState {
  finishReason?: string;
  usage?: LlmUsage;
}

/** The text of one chunk; records finish reason and usage; throws when the reply is blocked. */
function readChunk(chunk: GenerateContentResponse, state: StreamState): string {
  if (chunk.promptFeedback?.blockReason) throw new LlmError('blocked', 'prompt blocked');
  state.finishReason = chunk.candidates?.[0]?.finishReason ?? state.finishReason;
  if (state.finishReason && BLOCKED.has(state.finishReason)) {
    throw new LlmError('blocked', `reply blocked (${state.finishReason})`);
  }
  state.usage = usageOf(chunk) ?? state.usage;
  return textOf(chunk);
}

/** Token counts and finish reason for the log line (never the text). */
function describeUsage({ usage, finishReason }: StreamState): string {
  const count = (value: number | undefined) => (value === undefined ? '?' : String(value));
  return `prompt=${count(usage?.promptTokens)} output=${count(usage?.outputTokens)} cached=${count(usage?.cachedTokens)} finish=${finishReason ?? '?'}`;
}

function textOf(chunk: GenerateContentResponse): string {
  const parts = chunk.candidates?.[0]?.content?.parts ?? [];
  return parts
    .filter((part) => !part.thought)
    .map((part) => part.text ?? '')
    .join('');
}

function usageOf(chunk: GenerateContentResponse): LlmUsage | undefined {
  const meta = chunk.usageMetadata;
  if (!meta) return undefined;
  return {
    promptTokens: meta.promptTokenCount,
    outputTokens: meta.candidatesTokenCount,
    cachedTokens: meta.cachedContentTokenCount,
  };
}

/** SDK and network failures → LlmError (429 → rate_limited with the server's retry delay). */
export function toLlmError(error: unknown): LlmError {
  if (error instanceof LlmError) return error;
  if (error instanceof ApiError) {
    if (error.status === 429) {
      return new LlmError('rate_limited', 'gemini rate limited', {
        transient: true,
        retryAfterMs: retryDelayMs(error.message),
        cause: error,
      });
    }
    const transient = error.status >= 500 || error.status === 408;
    return new LlmError('unavailable', `gemini answered ${error.status}`, {
      transient,
      cause: error,
    });
  }
  return new LlmError('unavailable', 'gemini unreachable', { transient: true, cause: error });
}

/** `"retryDelay": "3s"` in the error details, as milliseconds. */
function retryDelayMs(message: string): number | undefined {
  const match = /"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/.exec(message);
  return match ? Math.round(Number(match[1]) * 1000) : undefined;
}
