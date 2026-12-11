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

// T073 (feature 004, US5): the voice list and the voice sample are reachable for a signed-in
// learner (routed to speech-svc) and refused for everybody else.

describe('/api/speech/voices and /api/speech/tts', () => {
  let app: INestApplication;
  let speech: Server;
  const seen: { method?: string; url?: string; userId?: string | string[] }[] = [];
  const savedEnv = { ...process.env };

  beforeAll(async () => {
    speech = createServer((req: IncomingMessage, res: ServerResponse) => {
      seen.push({ method: req.method, url: req.url, userId: req.headers['x-user-id'] });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify([{ id: 'af_heart', name: 'Heart', gender: 'female' }]));
    });
    await new Promise<void>((resolve) => speech.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(speech.address() as AddressInfo).port}`;
    Object.assign(
      process.env,
      gatewayTestEnv({ SPEECH_SVC_URL: url, RATE_LIMIT_PER_MINUTE: '1000' }),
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
    speech.closeAllConnections();
    await new Promise((resolve) => speech.close(resolve));
    process.env = savedEnv;
  });

  beforeEach(() => {
    seen.length = 0;
  });

  it('routes GET /api/speech/voices to speech-svc /voices for a signed-in learner', async () => {
    const learner = randomUUID();
    const res = await request(app.getHttpServer())
      .get('/api/speech/voices')
      .set('authorization', await bearer(learner))
      .expect(200);
    expect(res.body).toEqual([{ id: 'af_heart', name: 'Heart', gender: 'female' }]);
    expect(seen).toEqual([{ method: 'GET', url: '/voices', userId: learner }]);
  });

  it('routes POST /api/speech/tts (a voice sample) to speech-svc /tts', async () => {
    await request(app.getHttpServer())
      .post('/api/speech/tts')
      .set('authorization', await bearer())
      .send({ text: 'Hi, I am Heart.', voice: 'af_heart', speed: 'normal' })
      .expect(200);
    expect(seen.map((s) => `${s.method} ${s.url}`)).toEqual(['POST /tts']);
  });

  it('refuses both without a token, and never reaches speech-svc', async () => {
    await request(app.getHttpServer()).get('/api/speech/voices').expect(401);
    await request(app.getHttpServer()).post('/api/speech/tts').send({}).expect(401);
    await request(app.getHttpServer())
      .get('/api/speech/voices')
      .set('authorization', 'Bearer not-a-token')
      .expect(401);
    expect(seen).toEqual([]);
  });

  it('keeps every other speech path closed', async () => {
    await request(app.getHttpServer())
      .post('/api/speech/stt')
      .set('authorization', await bearer())
      .expect(404);
    expect(seen).toEqual([]);
  });
});
