import 'reflect-metadata';

import { randomUUID } from 'node:crypto';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { configureApp } from '../src/setup';

import { bearer, gatewayTestEnv, withMemoryRateLimit } from './test-env';

// T086 (feature 004, US7): the learner's recording is streamed through the gateway with a valid
// token only, and "delete all my recordings" is routed to conversation-svc.

const SESSION = randomUUID();
const MESSAGE = randomUUID();
const AUDIO = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x00, 0xff, 0x10, 0x80]); // not valid UTF-8

describe('/api/sessions/:id/messages/:messageId/audio and /api/recordings', () => {
  let app: INestApplication;
  let upstream: Server;
  const seen: { method?: string; url?: string; userId?: string | string[] }[] = [];
  const savedEnv = { ...process.env };

  beforeAll(async () => {
    upstream = createServer((req: IncomingMessage, res: ServerResponse) => {
      seen.push({ method: req.method, url: req.url, userId: req.headers['x-user-id'] });
      if (req.method === 'DELETE') return res.writeHead(204).end();
      res.writeHead(200, {
        'content-type': 'audio/webm',
        'content-length': String(AUDIO.length),
        'cache-control': 'private, no-store',
      });
      res.end(AUDIO);
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
    Object.assign(
      process.env,
      gatewayTestEnv({ CONVERSATION_SVC_URL: url, RATE_LIMIT_PER_MINUTE: '1000' }),
    );
    const moduleRef = await withMemoryRateLimit(
      Test.createTestingModule({ imports: [AppModule] }),
    ).compile();
    app = moduleRef.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    upstream.closeAllConnections();
    await new Promise((resolve) => upstream.close(resolve));
    process.env = savedEnv;
  });

  beforeEach(() => {
    seen.length = 0;
  });

  const audioPath = `/api/sessions/${SESSION}/messages/${MESSAGE}/audio`;

  it('streams the recording bytes, type and no-store header unchanged, as the token owner', async () => {
    const learner = randomUUID();
    const res = await request(app.getHttpServer())
      .get(audioPath)
      .set('authorization', await bearer(learner))
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(res.headers['content-type']).toBe('audio/webm');
    expect(res.headers['cache-control']).toBe('private, no-store');
    expect(Buffer.from(res.body as Buffer).equals(AUDIO)).toBe(true);
    expect(seen).toEqual([
      { method: 'GET', url: `/sessions/${SESSION}/messages/${MESSAGE}/audio`, userId: learner },
    ]);
  });

  it('replaces an x-user-id sent by the client with the one of the token', async () => {
    const learner = randomUUID();
    await request(app.getHttpServer())
      .get(audioPath)
      .set('authorization', await bearer(learner))
      .set('x-user-id', randomUUID())
      .expect(200);
    expect(seen[0]?.userId).toBe(learner);
  });

  it('refuses the recording without a token or with a bad one, never reaching conversation-svc', async () => {
    await request(app.getHttpServer()).get(audioPath).expect(401);
    await request(app.getHttpServer())
      .get(audioPath)
      .set('authorization', 'Bearer not-a-token')
      .expect(401);
    expect(seen).toEqual([]);
  });

  it('routes DELETE /api/recordings to conversation-svc /recordings for the token owner', async () => {
    const learner = randomUUID();
    await request(app.getHttpServer())
      .delete('/api/recordings')
      .set('authorization', await bearer(learner))
      .expect(204);
    expect(seen).toEqual([{ method: 'DELETE', url: '/recordings', userId: learner }]);
  });

  it('refuses DELETE /api/recordings without a token', async () => {
    await request(app.getHttpServer()).delete('/api/recordings').expect(401);
    expect(seen).toEqual([]);
  });
});
