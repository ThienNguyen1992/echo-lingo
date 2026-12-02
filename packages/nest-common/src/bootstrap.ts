import type { INestApplication, Type } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';

import { readBaseConfig } from './config/base-config';

/** Creates the Nest app, enables graceful shutdown and listens on `PORT` (or the default). */
export async function bootstrapService(
  appModule: Type<unknown>,
  defaultPort: number,
): Promise<INestApplication> {
  const { port } = readBaseConfig(defaultPort);
  const app = await NestFactory.create(appModule);
  app.enableShutdownHooks();
  await app.listen(port);
  return app;
}
