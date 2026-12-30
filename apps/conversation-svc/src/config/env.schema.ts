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
  /** An Ollama tag that answers when LLM_PROVIDER=gemini and Gemini cannot (quota, outage); empty = nobody does. */
  LLM_FALLBACK_MODEL: z.string().optional(),
  /** Used when LLM_PROVIDER=ollama or LLM_FALLBACK_MODEL is set: the local Ollama server. */
  OLLAMA_URL: env.url({ protocols: ['http', 'https'], default: 'http://localhost:11434' }),
  /** A story of 15 sentences at C1 is about 400 tokens. */
  LLM_MAX_OUTPUT_TOKENS: env.int({ min: 16, max: 8192, default: 512 }),
  /** FR-004: recent turns sent to the model as context. */
  LLM_HISTORY_TURNS: env.int({ min: 1, max: 100, default: 30 }),

  // Feature 004 (specs/004-voice-conversation/contracts/speech-api.md "Settings").
  /** speech-svc, used for speech-to-text and text-to-speech (internal only). */
  SPEECH_SVC_URL: env.url({ protocols: ['http', 'https'] }),
  /** pronunciation-svc, asked to score kept recordings for the report; without it the report has no such words. */
  PRONUNCIATION_SVC_URL: env.url({ protocols: ['http', 'https'] }),
  /** A spoken turn is "not understood" when the text is empty or confidence is below this. */
  STT_MIN_CONFIDENCE: z.coerce
    .number({ error: 'must be a number between 0 and 1' })
    .min(0, { error: 'must be a number between 0 and 1' })
    .max(1, { error: 'must be a number between 0 and 1' })
    .default(0.35),
  /** Sentences synthesised at the same time; replies are still played in order. */
  TTS_CONCURRENCY: env.int({ min: 1, max: 4, default: 2 }),
  /** Per-call limits (research R5): recognition 20 s, one sentence of speech 10 s. */
  STT_TIMEOUT_MS: env.int({ min: 1000, max: 60_000, default: 20_000 }),
  TTS_TIMEOUT_MS: env.int({ min: 1000, max: 30_000, default: 10_000 }),

  // Feature 005 (specs/005-topic-modes/contracts/topics-api.md "Settings").
  /** Model that writes and checks own topics (structured output); empty = LLM_MODEL_CHAT. */
  LLM_MODEL_ANALYSIS: z.string().optional(),
  /** FR-023: own-topic drafts a learner may generate in any 24 hours. */
  TOPIC_GENERATIONS_PER_DAY: env.int({ min: 1, max: 1000, default: 20 }),
  /** FR-019: time for a draft (all attempts together) before the learner gets the retry message. */
  TOPIC_GENERATION_TIMEOUT_MS: env.int({ min: 1000, max: 60_000, default: 10_000 }),
  /** Signs generated drafts (research R7); a secret, never logged. */
  TOPIC_DRAFT_SECRET: z.string().min(32, { error: 'must be at least 32 characters' }),

  // Feature 012 (specs/012-correction-modes/research.md R2).
  /** Time for the analysis of one learner message; later it is dropped and no card is shown. */
  CORRECTION_ANALYSIS_TIMEOUT_MS: env.int({ min: 1000, max: 10_000, default: 4000 }),

  // Feature 006 (specs/006-youtube-suggestion/research.md R11).
  /** media-svc, asked for videos after the learner agreed to an offer. */
  MEDIA_SVC_URL: env.url({ protocols: ['http', 'https'] }),
  /** Time the model's video tool waits for media-svc, in ms, 1000–15000 (default 6 s; its own search takes 5). */
  VIDEO_TOOL_TIMEOUT_MS: env.int({ min: 1000, max: 15_000, default: 6000 }),

  // Feature 007 (specs/007-image-discussion/research.md R5, R6, R11).
  /** Time the model's picture tool waits for media-svc, in ms, 1000–15000 (default 6 s; its own search takes 5). */
  IMAGE_TOOL_TIMEOUT_MS: env.int({ min: 1000, max: 15_000, default: 6000 }),
  /** How long a photo may stay in temporary memory, in seconds, 60–7200 (default and most: 2 hours, FR-026). */
  PICTURE_MEMORY_TTL_SEC: env.int({ min: 60, max: 7200, default: 7200 }),
  /** All photos in temporary memory together, in bytes, 1 MB–512 MB (default 64 MB); the oldest leave first. */
  PICTURE_MEMORY_MAX_BYTES: env.int({ min: 1_048_576, max: 536_870_912, default: 67_108_864 }),

  // Feature 016 (specs/016-learner-memory/research.md R8).
  /** Most a reply waits for the learner's memories, in ms, 1–1000 (default 300, FR-011). */
  MEMORY_RECALL_TIMEOUT_MS: env.int({ min: 1, max: 1000, default: 300 }),
});

export type ConversationConfig = AppConfig<typeof conversationEnvSchema>;
