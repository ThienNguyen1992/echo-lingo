import 'reflect-metadata';

import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { AggregatedHealth, ServiceHealth } from '@echo-lingo/contracts';
import type { ComponentName } from '@echo-lingo/contracts';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { configureApp } from '../src/setup';

import { gatewayTestEnv, withMemoryRateLimit } from './test-env';

type Handler = (req: IncomingMessage, res: ServerResponse) => void;

const healthy =
  (service: ComponentName): Handler =>
  (_req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify({
        service,
        status: 'up',
        version: '0.1.0',
        uptimeSec: 1,
        checks: [],
        timestamp: new Date().toISOString(),
      }),
    );
  };
/** Accepts the request and never answers. */
const hanging: Handler = () => undefined;

async function listen(handler: Handler): Promise<Server> {
  const server = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return server;
}
const urlOf = (server: Server) => `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

describe('api-gateway', () => {
  let app: INestApplication;
  const servers: Server[] = [];
  const savedEnv = { ...process.env };

  beforeAll(async () => {
    const user = await listen(healthy('user-svc'));
    const conversation = await listen(healthy('conversation-svc'));
    const media = await listen(hanging);
    const speech = await listen(healthy('speech-svc'));
    servers.push(user, conversation, media, speech);
    Object.assign(
      process.env,
      gatewayTestEnv({
        HEALTH_TIMEOUT_MS: '1000',
        USER_SVC_URL: urlOf(user),
        CONVERSATION_SVC_URL: urlOf(conversation),
        MEDIA_SVC_URL: urlOf(media),
        SPEECH_SVC_URL: urlOf(speech),
        // Nothing listens on port 9: connection refused.
        PRONUNCIATION_SVC_URL: 'http://127.0.0.1:9',
      }),
    );
    const moduleRef = await withMemoryRateLimit(
      Test.createTestingModule({ imports: [AppModule] }),
    ).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    for (const server of servers) server.closeAllConnections();
    await Promise.all(servers.map((s) => new Promise((resolve) => s.close(resolve))));
    process.env = savedEnv;
  });

  it('GET /health reports the gateway itself as up', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(ServiceHealth.parse(res.body)).toMatchObject({
      service: 'api-gateway',
      status: 'up',
      version: '0.1.0',
    });
  });

  it('GET /api/health answers within 5 s with a hanging and an unreachable service marked down', async () => {
    const started = Date.now();
    const res = await request(app.getHttpServer()).get('/api/health').expect(200);
    const elapsed = Date.now() - started;

    const body = AggregatedHealth.parse(res.body);
    expect(elapsed).toBeLessThan(5000);
    expect(body.durationMs).toBeLessThan(5000);
    expect(body.status).toBe('degraded');

    const byName = Object.fromEntries(body.components.map((c) => [c.service, c]));
    expect(Object.keys(byName).sort()).toEqual([
      'api-gateway',
      'conversation-svc',
      'media-svc',
      'pronunciation-svc',
      'speech-svc',
      'user-svc',
    ]);
    expect(byName['user-svc']).toMatchObject({ status: 'up', latencyMs: expect.any(Number) });
    expect(byName['user-svc']?.details?.service).toBe('user-svc');
    expect(byName['media-svc']).toMatchObject({ status: 'down' });
    expect(byName['media-svc']?.details).toBeUndefined();
    expect(byName['pronunciation-svc']).toMatchObject({ status: 'down' });
    expect(byName['api-gateway']).toMatchObject({ status: 'up' });
  });

  it('allows the web origin to read /api/health (CORS), with cookies (feature 002)', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/health')
      .set('origin', 'http://localhost:3000');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(res.headers['access-control-allow-credentials']).toBe('true');
    // The web reads the re-issued token after onboarding (feature 002 US3).
    expect(res.headers['access-control-expose-headers']).toBe('x-request-id,x-access-token');
  });
});
