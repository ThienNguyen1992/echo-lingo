import 'reflect-metadata';

import { randomUUID } from 'node:crypto';
import type { IncomingMessage, Server } from 'node:http';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { ERROR_CODES, SERVER_EVENTS, SOCKET_NAMESPACE } from '@echo-lingo/contracts';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';

import { AppModule } from '../src/app.module';
import { configureApp } from '../src/setup';

import { gatewayTestEnv, signTestToken, withMemoryRateLimit } from './test-env';

// T044 (feature 007, US2): `turn:text` with `advanceStep: true` reaches the turn route as it is;
// without it nothing else changes; a flag of the wrong type is refused before anything is sent.

const OWNER = randomUUID();
const SESSION = randomUUID();

describe('Socket.IO /conversation advanceStep (T044)', () => {
  let app: INestApplication;
  let upstream: Server;
  let gatewayUrl: string;
  const sockets: Socket[] = [];
  const calls: Array<{ url?: string; body: Record<string, unknown> }> = [];
  const savedEnv = { ...process.env };

  const readBody = (req: IncomingMessage) =>
    new Promise<Record<string, unknown>>((resolve) => {
      let text = '';
      req.on('data', (chunk: Buffer) => (text += chunk.toString()));
      req.on('end', () => resolve(text ? (JSON.parse(text) as Record<string, unknown>) : {}));
    });

  beforeAll(async () => {
    upstream = createServer((req, res) => {
      if (req.method === 'GET') {
        const owner = Boolean(req.headers['x-user-id']) && req.url?.includes(SESSION);
        res.writeHead(owner ? 200 : 404, { 'content-type': 'application/json' });
        res.end(owner ? '{}' : JSON.stringify({ code: 'NOT_FOUND', message: 'no' }));
        return;
      }
      void readBody(req).then((body) => {
        calls.push({ url: req.url, body });
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.write(`event: delta\ndata: ${JSON.stringify({ text: 'Now, what is happening?' })}\n\n`);
        res.write(
          `event: done\ndata: ${JSON.stringify({
            message: {
              id: randomUUID(),
              seq: 4,
              author: 'partner',
              content: 'Now, what is happening?',
              state: 'complete',
              createdAt: new Date().toISOString(),
              imageStep: 2,
            },
            turnCount: 2,
          })}\n\n`,
        );
        res.end();
      });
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

  beforeEach(() => {
    calls.length = 0;
  });

  async function joined(): Promise<Socket> {
    const socket = io(`${gatewayUrl}${SOCKET_NAMESPACE}`, {
      auth: { token: await signTestToken({ sub: OWNER }) },
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
    });
    sockets.push(socket);
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', resolve);
      socket.once('connect_error', reject);
    });
    await socket.emitWithAck('session:join', { sessionId: SESSION });
    return socket;
  }

  const once = <T>(socket: Socket, event: string) =>
    new Promise<T>((resolve) => socket.once(event, resolve));

  it('forwards advanceStep to the turn route and sends the step back with the reply', async () => {
    const socket = await joined();
    const done = once<{ message: { imageStep: number } }>(socket, SERVER_EVENTS.REPLY_DONE);
    socket.emit('turn:text', {
      sessionId: SESSION,
      text: "Let's move on, please.",
      advanceStep: true,
    });
    const reply = await done;
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(`/sessions/${SESSION}/turns`);
    expect(calls[0]?.body).toMatchObject({ text: "Let's move on, please.", advanceStep: true });
    expect(reply.message.imageStep).toBe(2);
  });

  it('sends no flag when the page sent none', async () => {
    const socket = await joined();
    const done = once(socket, SERVER_EVENTS.REPLY_DONE);
    socket.emit('turn:text', { sessionId: SESSION, text: 'A busy market.' });
    await done;
    expect(calls).toHaveLength(1);
    expect(calls[0]?.body).not.toHaveProperty('advanceStep');
    expect(calls[0]?.body).toMatchObject({ text: 'A busy market.' });
  });

  it('refuses a flag of the wrong type before anything is sent upstream', async () => {
    const socket = await joined();
    const error = once<{ code: string }>(socket, SERVER_EVENTS.ERROR);
    socket.emit('turn:text', { sessionId: SESSION, text: 'Hello', advanceStep: 'yes' });
    expect((await error).code).toBe(ERROR_CODES.VALIDATION_FAILED);
    expect(calls).toHaveLength(0);
  });
});
