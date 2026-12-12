import { APP_CONFIG, ConfigError } from '@echo-lingo/nest-common';
import { Global, Module } from '@nestjs/common';

import type { ConversationConfig } from '../config/env.schema';

import { FakeLlmProvider } from './fake-llm.provider';
import { FakeStructuredLlm } from './fake-structured.llm';
import { GeminiStructuredLlm } from './gemini-structured.llm';
import { GeminiProvider } from './gemini.provider';
import { LlmProvider } from './llm-provider';
import { OllamaStructuredLlm } from './ollama-structured.llm';
import { OllamaProvider } from './ollama.provider';
import { DEFAULT_RESILIENCE, ResilientLlmProvider } from './resilient-llm.provider';
import { StructuredLlm } from './structured-llm';
import { DEFAULT_TIMED, TimedStructuredLlm } from './timed-structured.llm';

type LlmConfig = Pick<
  ConversationConfig,
  'LLM_PROVIDER' | 'GEMINI_API_KEY' | 'LLM_MODEL_CHAT' | 'LLM_MAX_OUTPUT_TOKENS'
> &
  Partial<Pick<ConversationConfig, 'OLLAMA_URL'>>;

/**
 * Picks the `LlmProvider` from `LLM_PROVIDER` (factory provider; research R4). `gemini` needs
 * `GEMINI_API_KEY` and `LLM_MODEL_CHAT`; `ollama` needs `LLM_MODEL_CHAT` (and `OLLAMA_URL`, default
 * localhost). Both are wrapped in ResilientLlmProvider (timeouts, retries, circuit breaker); a local
 * model gets a longer first-chunk timeout because loading it can take a while. The fake stays
 * unwrapped so tests and CI are fast and repeatable.
 */
export function createLlmProvider(config: LlmConfig): LlmProvider {
  if (config.LLM_PROVIDER === 'fake') return new FakeLlmProvider();
  requireModelSettings(config);
  if (config.LLM_PROVIDER === 'ollama') {
    const ollama = new OllamaProvider({
      baseUrl: (config.OLLAMA_URL ?? 'http://localhost:11434').replace(/\/+$/, ''),
      model: config.LLM_MODEL_CHAT as string,
      maxOutputTokens: config.LLM_MAX_OUTPUT_TOKENS,
    });
    return new ResilientLlmProvider(ollama, { ...DEFAULT_RESILIENCE, firstChunkTimeoutMs: 60_000 });
  }
  const gemini = GeminiProvider.create(config.GEMINI_API_KEY as string, {
    model: config.LLM_MODEL_CHAT as string,
    maxOutputTokens: config.LLM_MAX_OUTPUT_TOKENS,
  });
  return new ResilientLlmProvider(gemini);
}

/** `GEMINI_API_KEY` (gemini) and `LLM_MODEL_CHAT` (gemini, ollama) must be set. */
function requireModelSettings(config: LlmConfig): void {
  const required =
    config.LLM_PROVIDER === 'ollama' ? ['LLM_MODEL_CHAT'] : ['GEMINI_API_KEY', 'LLM_MODEL_CHAT'];
  const missing = (required as ('GEMINI_API_KEY' | 'LLM_MODEL_CHAT')[]).filter(
    (key) => !config[key],
  );
  if (missing.length > 0) {
    throw new ConfigError(
      'conversation-svc',
      missing.map((key) => ({
        key,
        problem: `is required when LLM_PROVIDER=${config.LLM_PROVIDER}`,
      })),
    );
  }
}

type StructuredConfig = LlmConfig &
  Pick<ConversationConfig, 'TOPIC_GENERATION_TIMEOUT_MS'> &
  Partial<Pick<ConversationConfig, 'LLM_MODEL_ANALYSIS'>>;

/**
 * Factory Method pattern (https://refactoring.guru/design-patterns/factory-method): picks the
 * `StructuredLlm` from `LLM_PROVIDER` (feature 005, research R6) with the same settings rules as
 * the chat model; `LLM_MODEL_ANALYSIS` overrides the model (default `LLM_MODEL_CHAT`). Every
 * adapter, the fake included, is wrapped in TimedStructuredLlm, so the time budget of FR-019 is
 * the same in tests and in production.
 */
export function createStructuredLlm(config: StructuredConfig): StructuredLlm {
  const timed = (inner: StructuredLlm) =>
    new TimedStructuredLlm(inner, {
      ...DEFAULT_TIMED,
      budgetMs: config.TOPIC_GENERATION_TIMEOUT_MS,
    });
  if (config.LLM_PROVIDER === 'fake') return timed(new FakeStructuredLlm());
  requireModelSettings(config);
  const model = (config.LLM_MODEL_ANALYSIS || config.LLM_MODEL_CHAT) as string;
  if (config.LLM_PROVIDER === 'ollama') {
    const baseUrl = (config.OLLAMA_URL ?? 'http://localhost:11434').replace(/\/+$/, '');
    return timed(new OllamaStructuredLlm({ baseUrl, model }));
  }
  return timed(GeminiStructuredLlm.create(config.GEMINI_API_KEY as string, model));
}

@Global()
@Module({
  providers: [
    { provide: LlmProvider, inject: [APP_CONFIG], useFactory: createLlmProvider },
    { provide: StructuredLlm, inject: [APP_CONFIG], useFactory: createStructuredLlm },
  ],
  exports: [LlmProvider, StructuredLlm],
})
export class LlmModule {}
