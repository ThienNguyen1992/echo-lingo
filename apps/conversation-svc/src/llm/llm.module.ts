import { APP_CONFIG, ConfigError } from '@echo-lingo/nest-common';
import { Global, Module } from '@nestjs/common';

import type { ConversationConfig } from '../config/env.schema';

import { FakeLlmProvider } from './fake-llm.provider';
import { LlmProvider } from './llm-provider';

type LlmConfig = Pick<ConversationConfig, 'LLM_PROVIDER' | 'GEMINI_API_KEY' | 'LLM_MODEL_CHAT'>;

/**
 * Picks the `LlmProvider` from `LLM_PROVIDER` (factory provider; research R4). `gemini` needs
 * `GEMINI_API_KEY` and `LLM_MODEL_CHAT`; the Gemini adapter itself is added by T048 (phase 4).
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
  throw new ConfigError('conversation-svc', [
    { key: 'LLM_PROVIDER', problem: 'gemini is not available yet (feature 003 phase 4); use fake' },
  ]);
}

@Global()
@Module({
  providers: [{ provide: LlmProvider, inject: [APP_CONFIG], useFactory: createLlmProvider }],
  exports: [LlmProvider],
})
export class LlmModule {}
