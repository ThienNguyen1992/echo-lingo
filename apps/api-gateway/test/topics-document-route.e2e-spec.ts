import 'reflect-metadata';

import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { USER_ID_HEADER } from '@echo-lingo/contracts';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { configureApp } from '../src/setup';

import { bearer, gatewayTestEnv, withMemoryRateLimit } from './test-env';

// T010 (feature 013, US1): multipart requests to /api/topics/drafts/from-document reach
// conversation-svc with verified x-user-id and an intact ~2 MB document body.

interface CapturedRequest {
  method: string;
  url: string;
  userId: string | undefined;
  contentType: string | undefined;
  bodyBytes: number;
  containsTailMarker: boolean;
}

describe('topics document multipart route through the gateway (T010)', () => {
  let app: INestApplication;
  let upstream: Server;
  const captured: CapturedRequest[] = [];
  const savedEnv = { ...process.env };

  beforeAll(async () => {
    upstream = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        const body = Buffer.concat(chunks);
        captured.push({
          method: req.method ?? '',
          url: req.url ?? '',
          userId: req.headers[USER_ID_HEADER] as string | undefined,
          contentType: req.headers['content-type'],
          bodyBytes: body.length,
          containsTailMarker: body.includes('END_OF_2MB_DOCUMENT'),
        });
        res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}');
      });
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
    Object.assign(
      process.env,
      gatewayTestEnv({
        CONVERSATION_SVC_URL: url,
        RATE_LIMIT_PER_MINUTE: '1000',
      }),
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
    captured.length = 0;
  });

  it('rejects unauthenticated multipart calls with 401 before reaching conversation-svc', async () => {
    await request(app.getHttpServer())
      .post('/api/topics/drafts/from-document')
      .field('request', 'Data analyst interview')
      .field('level', 'B1')
      .attach('document', Buffer.from('CV content', 'utf8'), 'cv.txt')
      .expect(401);
    expect(captured).toEqual([]);
  });

  it('forwards multipart ~2 MB upload with verified x-user-id and stripped /api prefix', async () => {
    const learnerId = randomUUID();
    const payload = Buffer.concat([
      Buffer.alloc(2_000_000, 0x61),
      Buffer.from('END_OF_2MB_DOCUMENT', 'utf8'),
    ]);

    await request(app.getHttpServer())
      .post('/api/topics/drafts/from-document')
      .set('authorization', await bearer(learnerId))
      .set(USER_ID_HEADER, 'spoofed-user-id')
      .field('request', 'Data analyst interview')
      .field('level', 'B1')
      .attach('document', payload, 'large-notes.txt')
      .expect(200);

    expect(captured).toHaveLength(1);
    expect(captured[0]).toMatchObject({
      method: 'POST',
      url: '/topics/drafts/from-document',
      userId: learnerId,
      containsTailMarker: true,
    });
    expect(captured[0]?.contentType).toContain('multipart/form-data');
    expect(captured[0]?.bodyBytes).toBeGreaterThanOrEqual(payload.length);
  });
});
