/** data-model.md LogRecord.level */
export const LOG_LEVELS = ['trace', 'debug', 'info', 'warn', 'error', 'fatal'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

/**
 * `LOG_LEVEL` for the logger, read before the env schema is validated (the logger module is
 * built at import time). An invalid value falls back to `info` here and is then reported by
 * `validateEnv`, which stops the service.
 */
export function readLogLevel(env: NodeJS.ProcessEnv = process.env): LogLevel {
  const level = env.LOG_LEVEL as LogLevel | undefined;
  return level && LOG_LEVELS.includes(level) ? level : 'info';
}
