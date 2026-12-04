import { APP_CONFIG } from '@echo-lingo/nest-common';
import type { INestApplication } from '@nestjs/common';
import helmet from 'helmet';

import type { GatewayConfig } from './config/env.schema';

/**
 * App-level setup shared by main.ts and the e2e tests (T078): security headers and CORS for the
 * web client (`WEB_ORIGIN`), which calls the gateway from the browser.
 */
export function configureApp(app: INestApplication): void {
  const config = app.get<GatewayConfig>(APP_CONFIG);
  // cross-origin: the web client on another port may load responses (e.g. audio) from here.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  // credentials: the browser must send and store the `el_rt` refresh cookie (feature 002).
  app.enableCors({
    origin: config.WEB_ORIGIN,
    credentials: true,
    exposedHeaders: ['x-request-id'],
  });
}
