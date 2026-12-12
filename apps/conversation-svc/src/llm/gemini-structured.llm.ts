import { GoogleGenAI } from '@google/genai';
import type { GenerateContentParameters, GenerateContentResponse } from '@google/genai';
import { Logger } from '@nestjs/common';

import { BLOCKED, toLlmError } from './gemini.provider';
import { LlmError } from './llm-provider';
import { parseJson, STRUCTURED_MAX_OUTPUT_TOKENS, StructuredLlm } from './structured-llm';
import type { StructuredRequest } from './structured-llm';

/** The one SDK call the adapter needs (lets the tests replace the SDK). */
export interface GeminiJsonModels {
  generateContent(params: GenerateContentParameters): Promise<GenerateContentResponse>;
}

/**
 * Adapter pattern (https://refactoring.guru/design-patterns/adapter): Gemini's JSON-schema output
 * (`responseMimeType: application/json` + `responseJsonSchema`) behind `StructuredLlm` (research
 * R6). The input is the one `user` turn; thinking is off on Flash models. A refused prompt or answer
 * is `LlmError('blocked')`; text that is not JSON is `unavailable`. Token counts are logged, never
 * the text.
 */
export class GeminiStructuredLlm extends StructuredLlm {
  private readonly logger = new Logger(GeminiStructuredLlm.name);

  constructor(
    private readonly models: GeminiJsonModels,
    private readonly model: string,
  ) {
    super();
  }

  static create(apiKey: string, model: string): GeminiStructuredLlm {
    return new GeminiStructuredLlm(new GoogleGenAI({ apiKey }).models, model);
  }

  async generateObject(request: StructuredRequest, signal: AbortSignal): Promise<unknown> {
    let response: GenerateContentResponse;
    try {
      response = await this.models.generateContent(this.params(request, signal));
    } catch (error) {
      throw toLlmError(error);
    }
    this.logger.log(`gemini ${request.purpose}: ${describeUsage(response)}`);
    return readAnswer(response);
  }

  private params(request: StructuredRequest, signal: AbortSignal): GenerateContentParameters {
    return {
      model: this.model,
      contents: [{ role: 'user', parts: [{ text: request.input }] }],
      config: {
        systemInstruction: request.systemInstruction,
        responseMimeType: 'application/json',
        responseJsonSchema: request.jsonSchema,
        maxOutputTokens: STRUCTURED_MAX_OUTPUT_TOKENS,
        abortSignal: signal,
        ...(this.model.includes('flash') ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
      },
    };
  }
}

/** The JSON answer; a refused prompt or answer is `blocked`. */
function readAnswer(response: GenerateContentResponse): unknown {
  if (response.promptFeedback?.blockReason) throw new LlmError('blocked', 'prompt blocked');
  const finish = response.candidates?.[0]?.finishReason;
  if (finish && BLOCKED.has(finish)) throw new LlmError('blocked', `answer blocked (${finish})`);
  return parseJson(response.text);
}

/** Token counts and finish reason for the log line (never the text). */
function describeUsage(response: GenerateContentResponse): string {
  const meta = response.usageMetadata;
  const finish = response.candidates?.[0]?.finishReason;
  return `prompt=${meta?.promptTokenCount ?? '?'} output=${meta?.candidatesTokenCount ?? '?'} finish=${finish ?? '?'}`;
}
