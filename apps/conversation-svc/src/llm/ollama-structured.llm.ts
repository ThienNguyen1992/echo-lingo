import { Logger } from '@nestjs/common';

import { LlmError } from './llm-provider';
import type { FetchLike } from './ollama.provider';
import { toLlmError } from './ollama.provider';
import { parseJson, STRUCTURED_MAX_OUTPUT_TOKENS, StructuredLlm } from './structured-llm';
import type { StructuredRequest } from './structured-llm';

export interface OllamaStructuredOptions {
  /** Base URL of the Ollama server, e.g. http://localhost:11434. */
  baseUrl: string;
  model: string;
}

/** The answer of a non-streamed `/api/chat` call. */
interface OllamaAnswer {
  message?: { content?: string };
  prompt_eval_count?: number;
  eval_count?: number;
  error?: string;
}

/**
 * Adapter pattern (https://refactoring.guru/design-patterns/adapter): a local Ollama server's
 * structured output (`POST /api/chat` with `format: <JSON Schema>`, not streamed) behind
 * `StructuredLlm`, for working offline. Token counts are logged, never the text.
 */
export class OllamaStructuredLlm extends StructuredLlm {
  private readonly logger = new Logger(OllamaStructuredLlm.name);

  constructor(
    private readonly options: OllamaStructuredOptions,
    private readonly fetchFn: FetchLike = (url, init) => fetch(url, init),
  ) {
    super();
  }

  async generateObject(request: StructuredRequest, signal: AbortSignal): Promise<unknown> {
    let answer: OllamaAnswer;
    try {
      const response = await this.fetchFn(`${this.options.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model: this.options.model,
          stream: false,
          format: request.jsonSchema,
          messages: [
            { role: 'system', content: request.systemInstruction },
            { role: 'user', content: request.input },
          ],
          options: { num_predict: STRUCTURED_MAX_OUTPUT_TOKENS, temperature: 0 },
        }),
        signal,
      });
      if (!response.ok) {
        const transient = response.status >= 500 || response.status === 408;
        const kind = response.status === 429 ? 'rate_limited' : 'unavailable';
        throw new LlmError(kind, `ollama answered ${response.status}`, {
          transient: transient || kind === 'rate_limited',
        });
      }
      answer = (await response.json()) as OllamaAnswer;
    } catch (error) {
      throw toLlmError(error);
    }
    if (answer.error) throw new LlmError('unavailable', 'ollama reported an error');
    this.logger.log(
      `ollama ${request.purpose}: prompt=${answer.prompt_eval_count ?? '?'} output=${answer.eval_count ?? '?'}`,
    );
    return parseJson(answer.message?.content);
  }
}
