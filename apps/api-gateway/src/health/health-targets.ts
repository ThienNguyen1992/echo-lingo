import type { ComponentName } from '@echo-lingo/contracts';

/** A backend component whose GET /health the gateway aggregates (data-model.md Component). */
export interface HealthTarget {
  service: ComponentName;
  url: string;
}

export interface AggregatedHealthConfig {
  /** Per-call budget (`HEALTH_TIMEOUT_MS`, default 3000): a slower component counts as down. */
  timeoutMs: number;
  targets: HealthTarget[];
}

/** DI token for {@link AggregatedHealthConfig}. */
export const AGGREGATED_HEALTH_CONFIG = Symbol('AGGREGATED_HEALTH_CONFIG');

const DEFAULT_TIMEOUT_MS = 3000;

/**
 * Reads the health targets from the environment (contracts/routing-and-logging.md), with the
 * compose hostnames as defaults. Phase 6 (T084) moves these keys into the validated env schema.
 */
export function readAggregatedHealthConfig(
  env: NodeJS.ProcessEnv = process.env,
): AggregatedHealthConfig {
  const timeout = Number(env.HEALTH_TIMEOUT_MS);
  return {
    timeoutMs: Number.isInteger(timeout) && timeout > 0 ? timeout : DEFAULT_TIMEOUT_MS,
    targets: [
      { service: 'user-svc', url: env.USER_SVC_URL || 'http://user-svc:4001' },
      {
        service: 'conversation-svc',
        url: env.CONVERSATION_SVC_URL || 'http://conversation-svc:4002',
      },
      { service: 'media-svc', url: env.MEDIA_SVC_URL || 'http://media-svc:4003' },
      { service: 'speech-svc', url: env.SPEECH_SVC_URL || 'http://speech-svc:8001' },
      {
        service: 'pronunciation-svc',
        url: env.PRONUNCIATION_SVC_URL || 'http://pronunciation-svc:8002',
      },
    ],
  };
}
