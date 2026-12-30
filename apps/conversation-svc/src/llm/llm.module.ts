import { APP_CONFIG, ConfigError } from '@echo-lingo/nest-common';
import { Global, Module } from '@nestjs/common';

import type { ConversationConfig } from '../config/env.schema';

import { AiActivityController } from './ai-activity.controller';
import { AiActivityLog } from './ai-activity.log';
import { FakeLlmProvider } from './fake-llm.provider';
import { FakeStructuredLlm } from './fake-structured.llm';
import { FallbackLlmProvider, FallbackStructuredLlm } from './fallback-llm';
import { GeminiStructuredLlm } from './gemini-structured.llm';
import { GeminiProvider } from './gemini.provider';
import { LlmProvider } from './llm-provider';
import { MonitoredLlmProvider, MonitoredStructuredLlm } from './monitored-llm';
import { OllamaStructuredLlm } from './ollama-structured.llm';
import { OllamaProvider } from './ollama.provider';
import { DEFAULT_RESILIENCE, ResilientLlmProvider } from './resilient-llm.provider';
import { StructuredLlm } from './structured-llm';
import { DEFAULT_TIMED, TimedStructuredLlm } from './timed-structured.llm';

type LlmConfig = Pick<
  ConversationConfig,
  'LLM_PROVIDER' | 'GEMINI_API_KEY' | 'LLM_MODEL_CHAT' | 'LLM_MAX_OUTPUT_TOKENS'
> &
  Partial<Pick<ConversationConfig, 'OLLAMA_URL' | 'LLM_FALLBACK_MODEL'>>;

/** Some replies of Gemini start after 4 s; with a second model at hand the learner does not wait 15 s for one. */
const FIRST_CHUNK_WITH_FALLBACK_MS = 6_000;

/**
 * Picks the `LlmProvider` from `LLM_PROVIDER` (factory provider; research R4). `gemini` needs
 * `GEMINI_API_KEY` and `LLM_MODEL_CHAT`; `ollama` needs `LLM_MODEL_CHAT` (and `OLLAMA_URL`, default
 * localhost). Both are wrapped in ResilientLlmProvider (timeouts, retries, circuit breaker); a local
 * model gets a longer first-chunk timeout because loading it can take a while. With
 * `LLM_FALLBACK_MODEL` a local model answers what Gemini cannot, at once instead of after retries. Every call of a
 * real model goes into `log`. The fake stays unwrapped so tests and CI are fast and repeatable.
 */
export function createLlmProvider(config: LlmConfig, log = new AiActivityLog()): LlmProvider {
  if (config.LLM_PROVIDER === 'fake') return new FakeLlmProvider();
  requireModelSettings(config);
  const ollama = (model: string) =>
    new ResilientLlmProvider(
      new MonitoredLlmProvider(
        new OllamaProvider({
          baseUrl: ollamaUrl(config),
          model,
          maxOutputTokens: config.LLM_MAX_OUTPUT_TOKENS,
        }),
        { model, fallback: config.LLM_PROVIDER === 'gemini' },
        log,
      ),
      { ...DEFAULT_RESILIENCE, firstChunkTimeoutMs: 60_000 },
    );
  if (config.LLM_PROVIDER === 'ollama') return ollama(config.LLM_MODEL_CHAT as string);
  const model = config.LLM_MODEL_CHAT as string;
  const gemini = new MonitoredLlmProvider(
    GeminiProvider.create(config.GEMINI_API_KEY as string, {
      model,
      maxOutputTokens: config.LLM_MAX_OUTPUT_TOKENS,
    }),
    { model, fallback: false },
    log,
  );
  if (!config.LLM_FALLBACK_MODEL) return new ResilientLlmProvider(gemini);
  return new FallbackLlmProvider(
    new ResilientLlmProvider(gemini, {
      ...DEFAULT_RESILIENCE,
      retries: 0,
      firstChunkTimeoutMs: FIRST_CHUNK_WITH_FALLBACK_MS,
    }),
    ollama(config.LLM_FALLBACK_MODEL),
  );
}

const ollamaUrl = ({ OLLAMA_URL }: LlmConfig): string =>
  (OLLAMA_URL ?? 'http://localhost:11434').replace(/\/+$/, '');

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
export function createStructuredLlm(
  config: StructuredConfig,
  log = new AiActivityLog(),
): StructuredLlm {
  const timed = (inner: StructuredLlm) =>
    new TimedStructuredLlm(inner, {
      ...DEFAULT_TIMED,
      budgetMs: config.TOPIC_GENERATION_TIMEOUT_MS,
    });
  if (config.LLM_PROVIDER === 'fake') return timed(new FakeStructuredLlm());
  requireModelSettings(config);
  const model = (config.LLM_MODEL_ANALYSIS || config.LLM_MODEL_CHAT) as string;
  const ollama = (tag: string) =>
    new MonitoredStructuredLlm(
      new OllamaStructuredLlm({ baseUrl: ollamaUrl(config), model: tag }),
      { model: tag, fallback: config.LLM_PROVIDER === 'gemini' },
      log,
    );
  if (config.LLM_PROVIDER === 'ollama') return timed(ollama(model));
  const gemini = new MonitoredStructuredLlm(
    GeminiStructuredLlm.create(config.GEMINI_API_KEY as string, model),
    { model, fallback: false },
    log,
  );
  const { LLM_FALLBACK_MODEL: second } = config;
  return timed(second ? new FallbackStructuredLlm(gemini, ollama(second)) : gemini);
}

@Global()
@Module({
  controllers: [AiActivityController],
  providers: [
    AiActivityLog,
    { provide: LlmProvider, inject: [APP_CONFIG, AiActivityLog], useFactory: createLlmProvider },
    {
      provide: StructuredLlm,
      inject: [APP_CONFIG, AiActivityLog],
      useFactory: createStructuredLlm,
    },
  ],
  exports: [LlmProvider, StructuredLlm],
})
export class LlmModule {}
