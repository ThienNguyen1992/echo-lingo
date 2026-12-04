import type { INestApplication, Type } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { z } from 'zod';

import { CommonModule } from './common.module';
import { APP_CONFIG, ConfigError, exitOnConfigError, validateEnv } from './config/env';

export interface BootstrapOptions {
  /** App-level setup before listening, e.g. the gateway's helmet and CORS. */
  configure?: (app: INestApplication) => void;
  /** `false` for the gateway: proxied request bodies must reach the upstream untouched. */
  bodyParser?: boolean;
  /** Setting holding the listen port (the gateway uses `GATEWAY_PORT`); default `PORT`. */
  portKey?: string;
}

/** FR-010: check the settings before Nest starts; on failure print one JSON line and exit 1. */
function failFastOnInvalidSettings(): void {
  const options = CommonModule.registered;
  if (!options) return;
  try {
    validateEnv(options.service, options.envSchema ?? z.object({}));
  } catch (error) {
    if (error instanceof ConfigError) exitOnConfigError(error);
    throw error;
  }
}

/**
 * Validates the settings, creates the Nest app, installs the JSON logger, enables graceful
 * shutdown and listens on the configured port (or the default).
 */
export async function bootstrapService(
  appModule: Type<unknown>,
  defaultPort: number,
  { configure, bodyParser = true, portKey = 'PORT' }: BootstrapOptions = {},
): Promise<INestApplication> {
  failFastOnInvalidSettings();
  const app = await NestFactory.create(appModule, { bufferLogs: true, bodyParser });
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();
  configure?.(app);
  const config = app.get<Record<string, unknown>>(APP_CONFIG);
  await app.listen(Number(config[portKey] ?? defaultPort));
  return app;
}
