import { env } from '@echo-lingo/nest-common';
import type { AppConfig } from '@echo-lingo/nest-common';
import { z } from 'zod';

/** Which `LlmProvider` answers (specs/003 research R4): Gemini, a local Ollama, or the scripted fake. */
export const LLM_PROVIDERS = ['gemini', 'ollama', 'fake'] as const;

/** conversation-svc settings (contracts/routing-and-logging.md), validated at startup (FR-010). */
export const conversationEnvSchema = z.object({
  /** Its own database only (Principle I): role `conversation_svc` on `conversation_db`. */
  CONVERSATION_DB_URL: env.url({ protocols: ['postgres', 'postgresql'] }),
  RABBITMQ_URL: env.url({ protocols: ['amqp', 'amqps'] }),
  MINIO_ENDPOINT: env.url({ protocols: ['http', 'https'] }),
  /** Service account limited to the recordings bucket (created by infra/minio/init.sh). */
  MINIO_ACCESS_KEY: env.string(),
  MINIO_SECRET_KEY: env.string(),
  MINIO_BUCKET: env.string({ default: 'voice-recordings' }),

  // Feature 003 (specs/003-text-conversation/contracts/conversation-api.md "Settings").
  /** user-svc, asked for the learner's CEFR level when a session starts (research R9). */
  USER_SVC_URL: env.url({ protocols: ['http', 'https'] }),
  LLM_PROVIDER: z
    .enum(LLM_PROVIDERS, { error: `must be one of ${LLM_PROVIDERS.join(', ')}` })
    .default('fake'),
  /** Required when LLM_PROVIDER=gemini (checked by LlmModule); a secret, never logged. */
  GEMINI_API_KEY: z.string().optional(),
  /** Required when LLM_PROVIDER=gemini or ollama (an Ollama tag such as `qwen2.5:7b`). */
  LLM_MODEL_CHAT: z.string().optional(),
  /** Used when LLM_PROVIDER=ollama: the local Ollama server. */
  OLLAMA_URL: env.url({ protocols: ['http', 'https'], default: 'http://localhost:11434' }),
  LLM_MAX_OUTPUT_TOKENS: env.int({ min: 16, max: 8192, default: 256 }),
  /** FR-004: recent turns sent to the model as context. */
  LLM_HISTORY_TURNS: env.int({ min: 1, max: 100, default: 30 }),
});

export type ConversationConfig = AppConfig<typeof conversationEnvSchema>;
