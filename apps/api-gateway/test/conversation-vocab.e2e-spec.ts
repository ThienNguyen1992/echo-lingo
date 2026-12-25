import 'reflect-metadata';

import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { SOCKET_NAMESPACE } from '@echo-lingo/contracts';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';

import { AppModule } from '../src/app.module';
import { configureApp } from '../src/setup';

import { gatewayTestEnv, signTestToken, withMemoryRateLimit } from './test-env';

// T038 (feature 005, US2): gateway relays `vocab` SSE as `vocab:used` to every tab and sends `targetWords` on `session:ended`.

const OWNER = randomUUID();
const SESSION = randomUUID();

const message = (seq: number, author: 'learner' | 'partner', content: string) => ({
  id: randomUUID(),
  seq,
  author,
  content,
  state: 'complete',
  createdAt: new Date().toISOString(),
});

const ENDED_WITH_WORDS = {
  id: SESSION,
  mode: 'topic',
  status: 'ended',
  cefrLevel: 'B1',
  startedAt: '2026-12-12T08:00:00.000Z',
  endedAt: '2026-12-12T08:05:42.000Z',
  durationSec: 342,
  turnCount: 1,
  topicTitle: 'Checking in at a hotel',
  topicKind: 'library',
  targetWords: { used: 3, total: 9 },
};

describe('Socket.IO /conversation vocabulary relay (T038)', () => {
  let app: INestApplication;
  let upstream: Server;
  let gatewayUrl: string;
  const sockets: Socket[] = [];
  const savedEnv = { ...process.env };

  beforeAll(async () => {
    upstream = createServer((req, res) => {
      const owner = req.headers['x-user-id'] === OWNER && req.url?.includes(SESSION);
      if (req.method === 'GET') {
        res.writeHead(owner ? 200 : 404, { 'content-type': 'application/json' });
        res.end(owner ? '{}' : JSON.stringify({ code: 'NOT_FOUND', message: 'no' }));
        return;
      }
      if (req.url?.endsWith('/end')) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(ENDED_WITH_WORDS));
        return;
      }
      req.resume();
      req.on('end', () => {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        const send = (event: string, data: unknown) =>
          res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        send('accepted', { learnerMessage: message(2, 'learner', 'My reservation is ready.') });
        send('vocab', { words: ['reservation'] });
        send('delta', { text: 'Great!' });
        send('done', { message: message(3, 'partner', 'Great!'), turnCount: 1 });
        res.end();
      });
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
    Object.assign(
      process.env,
      gatewayTestEnv({
        CONVERSATION_SVC_URL: url,
        RATE_LIMIT_PER_MINUTE: '1000',
        CHAT_RATE_LIMIT_PER_MINUTE: '100',
      }),
    );
    const moduleRef = await withMemoryRateLimit(
      Test.createTestingModule({ imports: [AppModule] }),
    ).compile();
    app = moduleRef.createNestApplication({ bodyParser: false });
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    gatewayUrl = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    for (const socket of sockets) socket.disconnect();
    await app.close();
    upstream.closeAllConnections();
    await new Promise((resolve) => upstream.close(resolve));
    process.env = savedEnv;
  });

  async function connected(token: string): Promise<Socket> {
    const socket = io(`${gatewayUrl}${SOCKET_NAMESPACE}`, {
      auth: { token },
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
    });
    sockets.push(socket);
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', resolve);
      socket.once('connect_error', reject);
    });
    return socket;
  }

  const next = <T>(socket: Socket, event: string) =>
    new Promise<T>((resolve) => socket.once(event, resolve));

  it('relays vocab as vocab:used to every socket in the room and targetWords on session:ended', async () => {
    const token = await signTestToken({ sub: OWNER });
    const [tab1, tab2] = [await connected(token), await connected(token)];
    await tab1.emitWithAck('session:join', { sessionId: SESSION });
    await tab2.emitWithAck('session:join', { sessionId: SESSION });

    const vocab1 = next<{ sessionId: string; words: string[] }>(tab1, 'vocab:used');
    const vocab2 = next<{ sessionId: string; words: string[] }>(tab2, 'vocab:used');
    const done2 = next(tab2, 'reply:done');
    tab1.emit('turn:text', { sessionId: SESSION, text: 'My reservation is ready.' });

    expect(await vocab1).toEqual({ sessionId: SESSION, words: ['reservation'] });
    expect(await vocab2).toEqual({ sessionId: SESSION, words: ['reservation'] });
    await done2;

    const ended1 = next<{ sessionId: string; targetWords: { used: number; total: number } | null }>(
      tab1,
      'session:ended',
    );
    const ended2 = next<{ sessionId: string; targetWords: { used: number; total: number } | null }>(
      tab2,
      'session:ended',
    );
    tab1.emit('session:end', { sessionId: SESSION });

    expect(await ended1).toMatchObject({
      sessionId: SESSION,
      durationSec: 342,
      turnCount: 1,
      targetWords: { used: 3, total: 9 },
    });
    expect(await ended2).toMatchObject({
      sessionId: SESSION,
      targetWords: { used: 3, total: 9 },
    });
  });
});
