import { APP_CONFIG, ConfigError } from '@echo-lingo/nest-common';
import { Global, Module } from '@nestjs/common';

import type { ConversationConfig } from '../config/env.schema';

import { FakeLlmProvider } from './fake-llm.provider';
import { GeminiProvider } from './gemini.provider';
import { LlmProvider } from './llm-provider';
import { OllamaProvider } from './ollama.provider';
import { DEFAULT_RESILIENCE, ResilientLlmProvider } from './resilient-llm.provider';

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

@Global()
@Module({
  providers: [{ provide: LlmProvider, inject: [APP_CONFIG], useFactory: createLlmProvider }],
  exports: [LlmProvider],
})
export class LlmModule {}
