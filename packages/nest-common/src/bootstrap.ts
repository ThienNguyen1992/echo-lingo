import type { INestApplication, Type } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import { readBaseConfig } from './config/base-config';

/**
 * Creates the Nest app, enables graceful shutdown and listens on `PORT` (or the default).
 * `configure` runs before listening, for app-level setup such as the gateway's CORS policy.
 */
export async function bootstrapService(
  appModule: Type<unknown>,
  defaultPort: number,
  configure?: (app: INestApplication) => void,
): Promise<INestApplication> {
  const { port } = readBaseConfig(defaultPort);
  const app = await NestFactory.create(appModule);
  app.enableShutdownHooks();
  configure?.(app);
  await app.listen(port);
  return app;
}
