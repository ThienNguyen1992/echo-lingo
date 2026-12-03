import type { INestApplication } from '@nestjs/common';

const DEFAULT_WEB_ORIGIN = 'http://localhost:3000';

/**
 * App-level setup shared by main.ts and the e2e tests. CORS lets the web client (WEB_ORIGIN)
 * read the gateway from the browser — needed by the /status page; T078 adds helmet here.
 */
export function configureApp(app: INestApplication, env: NodeJS.ProcessEnv = process.env): void {
  app.enableCors({ origin: env.WEB_ORIGIN || DEFAULT_WEB_ORIGIN });
}
