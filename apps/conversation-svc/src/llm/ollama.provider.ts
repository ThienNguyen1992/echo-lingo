import { Logger } from '@nestjs/common';

import { LlmError, LlmProvider } from './llm-provider';
import type { ChatTurn, LlmEvent, LlmRequest, LlmUsage } from './llm-provider';

/** The one HTTP call the adapter needs (lets the tests replace `fetch`). */
export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface OllamaOptions {
  /** Base URL of the Ollama server, e.g. http://localhost:11434. */
  baseUrl: string;
  model: string;
  maxOutputTokens: number;
}

/** One line of Ollama's `/api/chat` stream (newline-delimited JSON). */
interface OllamaChunk {
  message?: { content?: string };
  done?: boolean;
  done_reason?: string;
  prompt_eval_count?: number;
  eval_count?: number;
  error?: string;
}

interface OllamaMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/**
 * Adapter pattern (https://refactoring.guru/design-patterns/adapter): a local Ollama server
 * (`POST /api/chat`, streamed) behind `LlmProvider`, for working offline with an open model. The
 * system instruction is the first `system` message; learner turns are `user`, partner turns
 * `assistant`. Token counts are logged, never the text. Uses the built-in `fetch`, no SDK. It
 * ignores `LlmRequest.pictures` (and tools): an open local model is for offline work on the words only.
 */
export class OllamaProvider extends LlmProvider {
  private readonly logger = new Logger(OllamaProvider.name);

  constructor(
    private readonly options: OllamaOptions,
    private readonly fetchFn: FetchLike = (url, init) => fetch(url, init),
  ) {
    super();
  }

  async *streamChat(request: LlmRequest, signal: AbortSignal): AsyncIterable<LlmEvent> {
    const state: StreamState = { finishReason: 'stop' };
    try {
      for await (const chunk of readChunks(await this.open(request, signal))) {
        if (signal.aborted) return;
        const text = readChunk(chunk, state);
        if (text) yield { type: 'text', text };
      }
    } catch (error) {
      if (signal.aborted) return;
      throw toLlmError(error);
    }
    this.logger.log(`ollama ${request.purpose}: ${describeUsage(state)}`);
    yield { type: 'done', finishReason: state.finishReason, usage: state.usage };
  }

  private async open(
    request: LlmRequest,
    signal: AbortSignal,
  ): Promise<ReadableStream<Uint8Array>> {
    const response = await this.fetchFn(`${this.options.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(this.body(request)),
      signal,
    });
    if (!response.ok || !response.body) throw statusError(response.status);
    return response.body;
  }

  private body(request: LlmRequest) {
    const turns: ChatTurn[] =
      request.purpose === 'opener'
        ? [{ role: 'learner', text: request.instruction ?? 'Start the conversation.' }]
        : request.history;
    return {
      model: this.options.model,
      stream: true,
      messages: toMessages(request.systemInstruction, turns),
      options: { num_predict: this.options.maxOutputTokens },
    };
  }
}

interface StreamState {
  finishReason: 'stop' | 'max_tokens';
  usage?: LlmUsage;
}

/** Token counts and finish reason for the log line (never the text). */
function describeUsage({ usage, finishReason }: StreamState): string {
  const count = (value: number | undefined) => (value === undefined ? '?' : String(value));
  return `prompt=${count(usage?.promptTokens)} output=${count(usage?.outputTokens)} finish=${finishReason}`;
}

/** The text of one chunk; records finish reason and usage; throws on an error line. */
function readChunk(chunk: OllamaChunk, state: StreamState): string {
  if (chunk.error) throw new LlmError('unavailable', 'ollama reported an error');
  if (chunk.done) {
    state.finishReason = chunk.done_reason === 'length' ? 'max_tokens' : 'stop';
    state.usage = { promptTokens: chunk.prompt_eval_count, outputTokens: chunk.eval_count };
  }
  return chunk.message?.content ?? '';
}

/** Ollama messages: the system instruction first, then `user` / `assistant` turns. */
export function toMessages(systemInstruction: string, turns: ChatTurn[]): OllamaMessage[] {
  return [
    { role: 'system', content: systemInstruction },
    ...turns.map((turn): OllamaMessage => ({
      role: turn.role === 'learner' ? 'user' : 'assistant',
      content: turn.text,
    })),
  ];
}

/** Parses the NDJSON body into chunks, also when a line is split across network reads. */
async function* readChunks(body: ReadableStream<Uint8Array>): AsyncGenerator<OllamaChunk> {
  const decoder = new TextDecoder();
  let pending = '';
  for await (const part of body as unknown as AsyncIterable<Uint8Array>) {
    pending += decoder.decode(part, { stream: true });
    const lines = pending.split('\n');
    pending = lines.pop() ?? '';
    for (const line of lines) if (line.trim()) yield JSON.parse(line) as OllamaChunk;
  }
  pending += decoder.decode();
  if (pending.trim()) yield JSON.parse(pending) as OllamaChunk;
}

function statusError(status: number): LlmError {
  if (status === 429)
    return new LlmError('rate_limited', 'ollama rate limited', { transient: true });
  const transient = status >= 500 || status === 408;
  // 404 usually means the model is not pulled yet: a setup problem, not worth retrying.
  return new LlmError('unavailable', `ollama answered ${status}`, { transient });
}

/** Network and parsing failures → LlmError (a server that is not running is transient). */
export function toLlmError(error: unknown): LlmError {
  if (error instanceof LlmError) return error;
  return new LlmError('unavailable', 'ollama unreachable', { transient: true, cause: error });
}
