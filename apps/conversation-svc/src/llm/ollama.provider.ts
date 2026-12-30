import { Logger } from '@nestjs/common';

import { OTHER_SCRIPT } from '../common/vietnamese';

import { LlmError, LlmProvider, turnsWithNote } from './llm-provider';
import type {
  ChatTurn,
  LlmEvent,
  LlmRequest,
  LlmToolCall,
  LlmToolDeclaration,
  LlmToolResult,
  LlmUsage,
} from './llm-provider';
import { LinkStripper } from './strip-links';

/** How often the model may answer when a whole reply is not English. */
const MAX_ATTEMPTS = 2;
/** Nothing said yet, or a whole sentence. */
const SENTENCE_END = /(?:^|[.!?…]["'”’)]*)\s*$/;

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
  message?: { content?: string; tool_calls?: OllamaToolCall[] };
  done?: boolean;
  done_reason?: string;
  prompt_eval_count?: number;
  eval_count?: number;
  error?: string;
}

interface OllamaToolCall {
  function: { name: string; arguments?: Record<string, unknown> };
}

interface OllamaMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  tool_calls?: OllamaToolCall[];
  tool_name?: string;
}

/**
 * Adapter pattern (https://refactoring.guru/design-patterns/adapter): a local Ollama server
 * (`POST /api/chat`, streamed) behind `LlmProvider`, for working offline with an open model. The
 * system instruction is the first `system` message; learner turns are `user`, partner turns
 * `assistant`. Token counts are logged, never the text. Uses the built-in `fetch`, no SDK.
 * Tools are declared as Ollama functions; a model without tool support is asked again without them.
 * It ignores `LlmRequest.pictures`: the learner sees them, the local model is told that it does not.
 * A reply that slips into Chinese ends there; when nothing is left, the model is asked once more.
 * shortcut: a learner who writes Chinese and asks about it may get an error; let it through when that happens.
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
    let said = '';
    try {
      for await (const text of this.englishTexts(request, signal, state)) {
        said += text;
        yield { type: 'text', text };
      }
      if (signal.aborted) return;
      if (state.call) yield { type: 'tool_call', call: { ...state.call, raw: said } };
    } catch (error) {
      if (signal.aborted) return;
      throw toLlmError(error);
    }
    this.logger.log(`ollama ${request.purpose}: ${describeUsage(state)}`);
    yield { type: 'done', finishReason: state.finishReason, usage: state.usage };
  }

  /**
   * The text of the reply until it turns Chinese; asked for once more when it starts that way. Words already
   * sent stay and trail off with "…": waiting for whole sentences made the voice start 0.9 s later.
   */
  private async *englishTexts(
    request: LlmRequest,
    signal: AbortSignal,
    state: StreamState,
  ): AsyncGenerator<string> {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      let said = '';
      let left = false;
      for await (const text of this.texts(request, signal, state)) {
        const at = text.search(OTHER_SCRIPT);
        left = at >= 0;
        const english = left ? text.slice(0, at) : text;
        said += english;
        if (english) yield english;
        // Leaving the loop also stops the model.
        if (left) break;
      }
      if (!left) return;
      this.logger.warn(`ollama ${request.purpose}: left English, reply cut`);
      if (!SENTENCE_END.test(said)) yield '…';
      if (said.trim() || state.call) return;
    }
    throw new LlmError('unavailable', 'ollama did not answer in English', { transient: true });
  }

  /** The text of one answer of the model, without links. */
  private async *texts(
    request: LlmRequest,
    signal: AbortSignal,
    state: StreamState,
  ): AsyncGenerator<string> {
    const links = new LinkStripper();
    for await (const chunk of readChunks(await this.open(request, signal))) {
      if (signal.aborted) return;
      const text = links.push(readChunk(chunk, state));
      if (text) yield text;
    }
    const rest = links.end();
    if (rest) yield rest;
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
    if (response.status === 400 && request.tools?.length) {
      this.logger.warn('ollama refused the tools: asking again without them');
      return this.open({ ...request, tools: [] }, signal);
    }
    if (!response.ok || !response.body) throw statusError(response.status);
    return response.body;
  }

  private body(request: LlmRequest) {
    const turns: ChatTurn[] =
      request.purpose === 'opener'
        ? [{ role: 'learner', text: request.instruction ?? 'Start the conversation.' }]
        : turnsWithNote(request);
    return {
      model: this.options.model,
      stream: true,
      messages: [
        ...toMessages(systemOf(request), turns),
        ...(request.toolResult ? toolRound(request.toolResult) : []),
      ],
      ...(request.tools?.length ? { tools: request.tools.map(toFunction) } : {}),
      options: { num_predict: this.options.maxOutputTokens },
    };
  }
}

interface StreamState {
  finishReason: 'stop' | 'max_tokens';
  usage?: LlmUsage;
  /** The first function the model called (later ones in the same turn are not answered). */
  call?: LlmToolCall;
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
  state.call ??= firstCall(chunk);
  return chunk.message?.content ?? '';
}

function firstCall(chunk: OllamaChunk): LlmToolCall | undefined {
  const called = chunk.message?.tool_calls?.[0]?.function;
  return called && { name: called.name, args: called.arguments ?? {} };
}

/** A tool declaration as Ollama wants it: an object of required string parameters. */
function toFunction({ name, description, parameters }: LlmToolDeclaration) {
  const names = Object.keys(parameters);
  const properties = Object.fromEntries(
    names.map((key) => [key, { type: 'string', description: parameters[key] }]),
  );
  return {
    type: 'function',
    function: { name, description, parameters: { type: 'object', properties, required: names } },
  };
}

/**
 * What follows the learner's turn in the second request of a tool round: what the model had said (in a
 * message of its own, because Qwen's template drops a call that comes with text), the call, its answer.
 */
function toolRound({ call, result }: LlmToolResult): OllamaMessage[] {
  const said = typeof call.raw === 'string' ? call.raw.trim() : '';
  return [
    ...(said ? [{ role: 'assistant' as const, content: said }] : []),
    {
      role: 'assistant',
      content: '',
      tool_calls: [{ function: { name: call.name, arguments: call.args } }],
    },
    { role: 'tool', content: JSON.stringify(result), tool_name: call.name },
  ];
}

/** A small local model says "here is a video" with a made-up link instead of calling the function. */
const CALL_REMINDER =
  'Only a function call saves, shows or finds something: saying "I will save it" or "here is a video" ' +
  'does nothing. Call the function in the same reply. Never write a link, a URL or square brackets.';

/** The pictures are not sent, so the model must not pretend that it sees them. */
const BLIND =
  'The learner sees pictures, but you cannot see them. Do not say what is in them; ask the learner to ' +
  'describe them.';

/** The reminders come last, where a small model still follows them after a long instruction. */
function systemOf({ systemInstruction, pictures, tools }: LlmRequest): string {
  return [
    systemInstruction,
    ...(pictures?.length ? [BLIND] : []),
    ...(tools?.length ? [CALL_REMINDER] : []),
  ].join('\n\n');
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

export function statusError(status: number): LlmError {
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
