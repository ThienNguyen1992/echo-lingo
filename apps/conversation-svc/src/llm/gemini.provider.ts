import { ApiError, FinishReason, GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  Content,
  FunctionDeclaration,
  GenerateContentConfig,
  GenerateContentParameters,
  GenerateContentResponse,
  Part,
} from '@google/genai';
import { Logger } from '@nestjs/common';

import { LlmError, LlmProvider, turnsWithNote } from './llm-provider';
import type {
  ChatTurn,
  LlmEvent,
  LlmPicture,
  LlmRequest,
  LlmToolCall,
  LlmToolDeclaration,
  LlmUsage,
} from './llm-provider';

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
 * As little thinking as a Flash model allows: a short answer needs none, and it costs latency.
 * shortcut: gemini-3.8-flash does not know "minimal" and answers 400, choose per model when one is used.
 */
export function withoutThinking(model: string): Pick<GenerateContentConfig, 'thinkingConfig'> {
  return model.includes('flash')
    ? { thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } }
    : {};
}

/**
 * Adapter pattern (https://refactoring.guru/design-patterns/adapter): Gemini's streaming API
 * (`models.generateContentStream`) behind `LlmProvider` (research R4). Learner turns are `user`,
 * partner turns `model`; consecutive turns of one side are joined, and a conversation that starts
 * with the partner's opener gets a short `user` turn first, as the API expects. Token counts are
 * logged, never the text.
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

  /**
   * One request. When it carries pictures and the model refuses them before saying anything, the
   * same request is sent once more without them, so the learner still gets an answer (feature 007).
   */
  async *streamChat(request: LlmRequest, signal: AbortSignal): AsyncIterable<LlmEvent> {
    if (!request.pictures?.length) {
      yield* this.run(request, signal);
      return;
    }
    let started = false;
    try {
      for await (const event of this.run(request, signal)) {
        started = true;
        yield event;
      }
      return;
    } catch (error) {
      if (started || signal.aborted || !refusedPictures(error)) throw error;
      this.logger.warn('gemini refused the pictures: asking again without them');
    }
    const withoutPictures: LlmRequest = { ...request };
    delete withoutPictures.pictures;
    yield* this.run(withoutPictures, signal);
  }

  private async *run(request: LlmRequest, signal: AbortSignal): AsyncIterable<LlmEvent> {
    const state: StreamState = { parts: [] };
    try {
      const stream = await this.models.generateContentStream(this.params(request, signal));
      for await (const chunk of stream) {
        if (signal.aborted) return;
        const text = readChunk(chunk, state);
        if (text) yield { type: 'text', text };
      }
      if (state.call) yield { type: 'tool_call', call: state.call };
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
        : turnsWithNote(request);
    const contents = toContents(turns);
    if (request.toolResult) contents.push(...toolRound(request.toolResult));
    if (request.pictures?.length) addPictures(contents, request.pictures);
    return {
      model: this.options.model,
      contents,
      config: {
        systemInstruction: request.systemInstruction,
        ...(request.tools?.length
          ? { tools: [{ functionDeclarations: request.tools.map(toFunctionDeclaration) }] }
          : {}),
        maxOutputTokens: this.options.maxOutputTokens,
        abortSignal: signal,
        ...withoutThinking(this.options.model),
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

/**
 * Puts the pictures at the end of the last user turn (after the learner's words, or after the
 * tool's answer in a tool round), each one named by a text part so the model can tell them apart.
 */
export function addPictures(contents: Content[], pictures: LlmPicture[]): void {
  const parts: Part[] = pictures.flatMap((picture) => [
    { text: `${picture.label}:` },
    { inlineData: { mimeType: picture.mime, data: Buffer.from(picture.data).toString('base64') } },
  ]);
  const last = contents.at(-1);
  if (last?.role === 'user') last.parts = [...(last.parts ?? []), ...parts];
  else contents.push({ role: 'user', parts });
}

/** The model said no to the request itself (a bad or too large picture), not to the conversation. */
function refusedPictures(error: unknown): boolean {
  const cause = error instanceof LlmError ? error.options.cause : undefined;
  return cause instanceof ApiError && [400, 413, 415].includes(cause.status);
}

interface StreamState {
  finishReason?: string;
  usage?: LlmUsage;
  /** Every part of the model's turn so far, kept so a tool round can send the turn back as it was. */
  parts: Part[];
  /** The first function the model called (later ones in the same turn are not answered). */
  call?: LlmToolCall;
}

/** A tool declaration as Gemini wants it: an object of required string parameters. */
export function toFunctionDeclaration(tool: LlmToolDeclaration): FunctionDeclaration {
  const names = Object.keys(tool.parameters);
  return {
    name: tool.name,
    description: tool.description,
    ...(names.length > 0
      ? {
          parameters: {
            type: Type.OBJECT,
            properties: Object.fromEntries(
              names.map((name) => [
                name,
                { type: Type.STRING, description: tool.parameters[name] },
              ]),
            ),
            required: names,
          },
        }
      : {}),
  };
}

/**
 * The two contents that follow the learner's turn in the second request of a tool round: the
 * model's own turn, with its call (parts kept as they came, so a thought signature stays with the
 * call), then the tool's answer as the user's `functionResponse`.
 */
export function toolRound({ call, result }: NonNullable<LlmRequest['toolResult']>): Content[] {
  const parts =
    Array.isArray(call.raw) && call.raw.length > 0
      ? (call.raw as Part[])
      : [{ functionCall: { name: call.name, args: call.args } }];
  return [
    { role: 'model', parts },
    { role: 'user', parts: [{ functionResponse: { name: call.name, response: result } }] },
  ];
}

/** The text of one chunk; records finish reason and usage; throws when the reply is blocked. */
function readChunk(chunk: GenerateContentResponse, state: StreamState): string {
  if (chunk.promptFeedback?.blockReason) throw new LlmError('blocked', 'prompt blocked');
  state.finishReason = chunk.candidates?.[0]?.finishReason ?? state.finishReason;
  if (state.finishReason && BLOCKED.has(state.finishReason)) {
    throw new LlmError('blocked', `reply blocked (${state.finishReason})`);
  }
  state.usage = usageOf(chunk) ?? state.usage;
  recordParts(chunk, state);
  return textOf(chunk);
}

/** Keeps the model's parts, and the first function it called, for a tool round. */
function recordParts(chunk: GenerateContentResponse, state: StreamState): void {
  const parts = chunk.candidates?.[0]?.content?.parts ?? [];
  state.parts.push(...parts);
  const called = parts.find((part) => part.functionCall?.name)?.functionCall;
  if (called?.name && !state.call) {
    state.call = {
      name: called.name,
      args: (called.args ?? {}) as Record<string, unknown>,
      raw: state.parts,
    };
  }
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
