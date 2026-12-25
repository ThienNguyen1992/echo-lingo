import 'reflect-metadata';

import { randomUUID } from 'node:crypto';
import type { IncomingHttpHeaders, Server } from 'node:http';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { ErrorResponse, SOCKET_NAMESPACE } from '@echo-lingo/contracts';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { configureApp } from '../src/setup';

import { bearer, gatewayTestEnv, signTestToken, withMemoryRateLimit } from './test-env';

// T026 (feature 003, US1): the conversation socket relays turns from conversation-svc.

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

const ENDED = {
  id: SESSION,
  mode: 'free',
  status: 'ended',
  cefrLevel: 'B1',
  startedAt: '2026-12-06T08:00:00.000Z',
  endedAt: '2026-12-06T08:05:42.000Z',
  durationSec: 342,
  turnCount: 3,
};

describe('Socket.IO /conversation (contracts/conversation-api.md)', () => {
  let app: INestApplication;
  let upstream: Server;
  let gatewayUrl: string;
  const turnCalls: { url?: string; headers: IncomingHttpHeaders; body: string }[] = [];
  const endCalls: { url?: string; headers: IncomingHttpHeaders }[] = [];
  const sockets: Socket[] = [];
  const savedEnv = { ...process.env };

  beforeAll(async () => {
    // A fake conversation-svc: the owner check and the SSE turn stream.
    upstream = createServer((req, res) => {
      const owner = req.headers['x-user-id'] === OWNER && req.url?.includes(SESSION);
      if (req.method === 'GET') {
        res.writeHead(owner ? 200 : 404, { 'content-type': 'application/json' });
        res.end(
          owner
            ? '{}'
            : JSON.stringify({ code: 'NOT_FOUND', message: 'no', requestId: 'r-1234567' }),
        );
        return;
      }
      if (req.url?.endsWith('/end')) {
        endCalls.push({ url: req.url, headers: req.headers });
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(ENDED));
        return;
      }
      let body = '';
      req.on('data', (chunk: Buffer) => (body += chunk.toString()));
      req.on('end', () => {
        turnCalls.push({ url: req.url, headers: req.headers, body });
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        const send = (event: string, data: unknown) =>
          res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        send('accepted', { learnerMessage: message(2, 'learner', 'hello') });
        send('delta', { text: 'Hi ' });
        send('delta', { text: 'there!' });
        send('done', { message: message(3, 'partner', 'Hi there!'), turnCount: 1 });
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
        CHAT_RATE_LIMIT_PER_MINUTE: '3',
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

  function connect(token?: string): Socket {
    const socket = io(`${gatewayUrl}${SOCKET_NAMESPACE}`, {
      auth: token === undefined ? {} : { token },
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
    });
    sockets.push(socket);
    return socket;
  }

  async function connected(token: string): Promise<Socket> {
    const socket = connect(token);
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', resolve);
      socket.once('connect_error', reject);
    });
    return socket;
  }

  const join = (socket: Socket, sessionId: string) =>
    socket.emitWithAck('session:join', { sessionId }) as Promise<{ ok: boolean; code?: string }>;

  const next = <T>(socket: Socket, event: string) =>
    new Promise<T>((resolve) => socket.once(event, resolve));

  it('refuses a handshake without a token or with a bad one', async () => {
    for (const token of [undefined, 'not-a-jwt', await signTestToken({ expiresIn: -10 })]) {
      const socket = connect(token);
      const error = await next<Error & { data?: { code?: string } }>(socket, 'connect_error');
      expect(error.data?.code).toBe('UNAUTHENTICATED');
      expect(socket.connected).toBe(false);
    }
  });

  it('refuses session:join on a session of another learner', async () => {
    const socket = await connected(await signTestToken({ sub: randomUUID() }));
    expect(await join(socket, SESSION)).toEqual({ ok: false, code: 'NOT_FOUND' });
    const error = next<{ code: string }>(socket, 'error');
    socket.emit('turn:text', { sessionId: SESSION, text: 'hi' });
    expect((await error).code).toBe('NOT_FOUND');
  });

  it('relays turn:accepted, reply:delta and reply:done to every socket of the session', async () => {
    const token = await signTestToken({ sub: OWNER });
    const [tab1, tab2] = [await connected(token), await connected(token)];
    expect(await join(tab1, SESSION)).toEqual({ ok: true });
    expect(await join(tab2, SESSION)).toEqual({ ok: true });

    const seen = (socket: Socket) => {
      const events: string[] = [];
      socket.onAny((event: string) => events.push(event));
      return events;
    };
    const [events1, events2] = [seen(tab1), seen(tab2)];
    const done2 = next<{ state: string; turnCount: number; message: { content: string } }>(
      tab2,
      'reply:done',
    );
    tab1.emit('turn:text', { sessionId: SESSION, text: '  hello  ' });
    const done = await done2;
    expect(done).toMatchObject({
      state: 'complete',
      turnCount: 1,
      message: { content: 'Hi there!' },
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    for (const events of [events1, events2]) {
      expect(events).toEqual(['turn:accepted', 'reply:delta', 'reply:delta', 'reply:done']);
    }

    const call = turnCalls.at(-1);
    expect(call?.url).toBe(`/sessions/${SESSION}/turns`);
    expect(call?.headers['x-user-id']).toBe(OWNER);
    expect(call?.headers['x-request-id']).toMatch(/^[A-Za-z0-9-]{8,64}$/);
    expect(JSON.parse(call?.body ?? '{}')).toEqual({ text: 'hello' });
  });

  it('answers error RATE_LIMITED past CHAT_RATE_LIMIT_PER_MINUTE (3 in this test)', async () => {
    const socket = await connected(await signTestToken({ sub: OWNER }));
    await join(socket, SESSION);
    // The previous test already used 1 of the 3 messages of this learner.
    for (let i = 0; i < 2; i++) {
      const done = next(socket, 'reply:done');
      socket.emit('turn:text', { sessionId: SESSION, text: `msg ${i}` });
      await done;
    }
    const calls = turnCalls.length;
    const error = next<{ code: string; sessionId: string }>(socket, 'error');
    socket.emit('turn:text', { sessionId: SESSION, text: 'one too many' });
    expect(await error).toMatchObject({ code: 'RATE_LIMITED', sessionId: SESSION });
    expect(turnCalls).toHaveLength(calls);
  });

  it('answers 404 to the public POST /api/sessions/:id/turns', async () => {
    const calls = turnCalls.length;
    const res = await request(app.getHttpServer())
      .post(`/api/sessions/${SESSION}/turns`)
      .set('authorization', await bearer(OWNER))
      .send({ text: 'hi' })
      .expect(404);
    expect(ErrorResponse.parse(res.body).code).toBe('NOT_FOUND');
    expect(turnCalls).toHaveLength(calls);
  });

  it('session:end (T064): ends in conversation-svc and every tab gets session:ended', async () => {
    const token = await signTestToken({ sub: OWNER });
    const [tab1, tab2] = [await connected(token), await connected(token)];
    await join(tab1, SESSION);
    await join(tab2, SESSION);
    const ended1 = next<unknown>(tab1, 'session:ended');
    const ended2 = next<unknown>(tab2, 'session:ended');
    tab1.emit('session:end', { sessionId: SESSION });

    const expected = { sessionId: SESSION, durationSec: 342, turnCount: 3, targetWords: null };
    expect(await ended1).toEqual(expected);
    expect(await ended2).toEqual(expected);
    const call = endCalls.at(-1);
    expect(call?.url).toBe(`/sessions/${SESSION}/end`);
    expect(call?.headers['x-user-id']).toBe(OWNER);
  });

  it('session:end on a session the socket did not join → error NOT_FOUND, nothing ended', async () => {
    const socket = await connected(await signTestToken({ sub: OWNER }));
    const calls = endCalls.length;
    const error = next<{ code: string }>(socket, 'error');
    socket.emit('session:end', { sessionId: randomUUID() });
    expect((await error).code).toBe('NOT_FOUND');
    expect(endCalls).toHaveLength(calls);
  });
});
