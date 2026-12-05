import { APP_CONFIG, ConfigError } from '@echo-lingo/nest-common';
import { Global, Module } from '@nestjs/common';

import type { ConversationConfig } from '../config/env.schema';

import { FakeLlmProvider } from './fake-llm.provider';
import { GeminiProvider } from './gemini.provider';
import { LlmProvider } from './llm-provider';
import { ResilientLlmProvider } from './resilient-llm.provider';

type LlmConfig = Pick<
  ConversationConfig,
  'LLM_PROVIDER' | 'GEMINI_API_KEY' | 'LLM_MODEL_CHAT' | 'LLM_MAX_OUTPUT_TOKENS'
>;

/**
 * Picks the `LlmProvider` from `LLM_PROVIDER` (factory provider; research R4). `gemini` needs
 * `GEMINI_API_KEY` and `LLM_MODEL_CHAT` and is wrapped in ResilientLlmProvider (timeouts,
 * retries, circuit breaker). The fake stays unwrapped so tests and CI are fast and repeatable.
 */
export function createLlmProvider(config: LlmConfig): LlmProvider {
  if (config.LLM_PROVIDER === 'fake') return new FakeLlmProvider();
  const missing = (['GEMINI_API_KEY', 'LLM_MODEL_CHAT'] as const).filter((key) => !config[key]);
  if (missing.length > 0) {
    throw new ConfigError(
      'conversation-svc',
      missing.map((key) => ({ key, problem: 'is required when LLM_PROVIDER=gemini' })),
    );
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
