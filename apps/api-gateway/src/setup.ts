import type { INestApplication } from '@nestjs/common';
import helmet from 'helmet';

const DEFAULT_WEB_ORIGIN = 'http://localhost:3000';

/**
 * App-level setup shared by main.ts and the e2e tests (T078): security headers and CORS for the
 * web client (`WEB_ORIGIN`), which calls the gateway from the browser.
 */
export function configureApp(app: INestApplication, env: NodeJS.ProcessEnv = process.env): void {
  // cross-origin: the web client on another port may load responses (e.g. audio) from here.
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.enableCors({
    origin: env.WEB_ORIGIN || DEFAULT_WEB_ORIGIN,
    exposedHeaders: ['x-request-id'],
  });
}
