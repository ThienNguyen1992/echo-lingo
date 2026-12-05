import { APP_CONFIG } from '@echo-lingo/nest-common';
import type { INestApplication } from '@nestjs/common';
import helmet from 'helmet';

import type { GatewayConfig } from './config/env.schema';
import { GatewayIoAdapter } from './conversation/io-adapter';

/**
 * App-level setup shared by main.ts and the e2e tests (T078): security headers and CORS for the
 * web client (`WEB_ORIGIN`), which calls the gateway from the browser, and the Socket.IO
 * adapter of the conversation namespace (feature 003).
 */
export function configureApp(app: INestApplication): void {
  const config = app.get<GatewayConfig>(APP_CONFIG);
  // cross-origin: the web client on another port may load responses (e.g. audio) from here.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  // credentials: the browser must send and store the `el_rt` refresh cookie (feature 002).
  app.enableCors({
    origin: config.WEB_ORIGIN,
    credentials: true,
    // x-access-token: PATCH /api/users/me re-issues the token when onboarding completes (002).
    exposedHeaders: ['x-request-id', 'x-access-token'],
  });
  app.useWebSocketAdapter(new GatewayIoAdapter(app, config.WEB_ORIGIN));
}
