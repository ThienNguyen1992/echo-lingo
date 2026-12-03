import type { INestApplication, Type } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';

import { readBaseConfig } from './config/base-config';

export interface BootstrapOptions {
  /** App-level setup before listening, e.g. the gateway's helmet and CORS. */
  configure?: (app: INestApplication) => void;
  /** `false` for the gateway: proxied request bodies must reach the upstream untouched. */
  bodyParser?: boolean;
}

/**
 * Creates the Nest app with the JSON logger (US3), enables graceful shutdown and listens on
 * `PORT` (or the default).
 */
export async function bootstrapService(
  appModule: Type<unknown>,
  defaultPort: number,
  { configure, bodyParser = true }: BootstrapOptions = {},
): Promise<INestApplication> {
  const { port } = readBaseConfig(defaultPort);
  const app = await NestFactory.create(appModule, { bufferLogs: true, bodyParser });
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();
  configure?.(app);
  await app.listen(port);
  return app;
}
