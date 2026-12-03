import { z } from 'zod';

export const LOG_LEVELS = ['trace', 'debug', 'info', 'warn', 'error', 'fatal'] as const;

export interface BaseConfig {
  port: number;
  logLevel: (typeof LOG_LEVELS)[number];
}

/**
 * Reads the settings every service needs before its own schema exists (Phase 2).
 * Throws an Error naming each invalid key; full fail-fast validation arrives in T083.
 */
export function readBaseConfig(
  defaultPort: number,
  env: NodeJS.ProcessEnv = process.env,
): BaseConfig {
  const schema = z.object({
    PORT: z.coerce.number().int().min(1).max(65535).default(defaultPort),
    LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
  });
  const result = schema.safeParse({
    PORT: env.PORT || undefined,
    LOG_LEVEL: env.LOG_LEVEL || undefined,
  });
  if (!result.success) {
    const keys = result.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Invalid configuration: ${keys}`);
  }
  return { port: result.data.PORT, logLevel: result.data.LOG_LEVEL };
}
