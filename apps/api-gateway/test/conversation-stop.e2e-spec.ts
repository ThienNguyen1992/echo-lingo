import 'reflect-metadata';

import { randomUUID } from 'node:crypto';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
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

// T046 (feature 003, US2): Stop, one reply at a time, and relayed failures on the socket.

const OWNER = randomUUID();
const SESSION = randomUUID();
const STOPPED_TEXT = 'Once upon a time';

const message = (
  seq: number,
  author: 'learner' | 'partner',
  content: string,
  state = 'complete',
) => ({
  id: randomUUID(),
  seq,
  author,
  content,
  state,
  createdAt: new Date().toISOString(),
});

/** A fake conversation-svc whose turn stream depends on the text sent. */
function fakeConversationSvc(log: { aborted: number }) {
  let stored = false;
  return (req: IncomingMessage, res: ServerResponse) => {
    if (req.method === 'GET') {
      const messages = [message(1, 'partner', 'Hi!'), message(2, 'learner', 'story')];
      if (stored) messages.push(message(3, 'partner', STOPPED_TEXT, 'stopped'));
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          id: SESSION,
          mode: 'free',
          status: 'open',
          cefrLevel: 'B1',
          startedAt: new Date().toISOString(),
          endedAt: null,
          durationSec: null,
          turnCount: 0,
          messages,
        }),
      );
      return;
    }
    if (req.url?.endsWith('/end')) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          id: SESSION,
          mode: 'free',
          status: 'ended',
          cefrLevel: 'B1',
          startedAt: new Date().toISOString(),
          endedAt: new Date().toISOString(),
          durationSec: 12,
          turnCount: 1,
        }),
      );
      return;
    }
    let body = '';
    req.on('data', (chunk: Buffer) => (body += chunk.toString()));
    req.on('end', () => {
      const { text } = JSON.parse(body) as { text: string };
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const send = (event: string, data: unknown) =>
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      send('accepted', { learnerMessage: message(2, 'learner', text) });
      if (text === 'blocked') {
        send('error', { code: 'LLM_BLOCKED', message: 'no' });
        res.end();
        return;
      }
      // A long story: a piece every 50 ms until the gateway closes the call.
      send('delta', { text: STOPPED_TEXT });
      const timer = setInterval(() => send('delta', { text: ' …' }), 50);
      res.on('close', () => {
        clearInterval(timer);
        log.aborted++;
        stored = true;
      });
    });
  };
}

describe('Socket.IO /conversation — Stop and failures', () => {
  let app: INestApplication;
  let upstream: Server;
  let gatewayUrl: string;
  const log = { aborted: 0 };
  const sockets: Socket[] = [];
  const savedEnv = { ...process.env };

  beforeAll(async () => {
    upstream = createServer(fakeConversationSvc(log));
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
    Object.assign(process.env, gatewayTestEnv({ CONVERSATION_SVC_URL: url }));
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

  async function joined(expiresIn?: number): Promise<Socket> {
    const socket = io(`${gatewayUrl}${SOCKET_NAMESPACE}`, {
      auth: { token: await signTestToken({ sub: OWNER, expiresIn }) },
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
    });
    sockets.push(socket);
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', resolve);
      socket.once('connect_error', reject);
    });
    expect(await socket.emitWithAck('session:join', { sessionId: SESSION })).toEqual({ ok: true });
    return socket;
  }

  const next = <T>(socket: Socket, event: string) =>
    new Promise<T>((resolve) => socket.once(event, resolve));

  it('refuses a second message while a reply runs, and turn:cancel stops it for the room', async () => {
    const [tab1, tab2] = [await joined(), await joined()];
    const firstDelta = next(tab1, 'reply:delta');
    tab1.emit('turn:text', { sessionId: SESSION, text: 'tell me a story' });
    await firstDelta;

    const busy = next<{ code: string }>(tab1, 'error');
    tab1.emit('turn:text', { sessionId: SESSION, text: 'hello?' });
    expect((await busy).code).toBe('REPLY_IN_PROGRESS');

    const done = next<{ state: string; message: { content: string; state: string } | null }>(
      tab2,
      'reply:done',
    );
    const stoppedAt = Date.now();
    tab1.emit('turn:cancel', { sessionId: SESSION });
    const result = await done;
    expect(Date.now() - stoppedAt).toBeLessThan(1000);
    expect(log.aborted).toBe(1);
    expect(result.state).toBe('stopped');
    expect(result.message).toMatchObject({ content: STOPPED_TEXT, state: 'stopped' });
  });

  it('relays an upstream error to the room', async () => {
    const socket = await joined();
    const error = next<{ code: string; sessionId: string }>(socket, 'error');
    socket.emit('turn:text', { sessionId: SESSION, text: 'blocked' });
    expect(await error).toEqual(
      expect.objectContaining({ code: 'LLM_BLOCKED', sessionId: SESSION }),
    );
  });

  it('turn:cancel with no running reply does nothing', async () => {
    const socket = await joined();
    let done = false;
    socket.once('reply:done', () => (done = true));
    socket.emit('turn:cancel', { sessionId: SESSION });
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(done).toBe(false);
  });

  it('session:end while a reply runs stops it first, then ends (T064)', async () => {
    const socket = await joined();
    const firstDelta = next(socket, 'reply:delta');
    socket.emit('turn:text', { sessionId: SESSION, text: 'another story' });
    await firstDelta;

    const order: string[] = [];
    socket.on('reply:done', () => order.push('reply:done'));
    const ended = next<{ durationSec: number }>(socket, 'session:ended');
    socket.on('session:ended', () => order.push('session:ended'));
    const aborted = log.aborted;
    socket.emit('session:end', { sessionId: SESSION });
    expect(await ended).toMatchObject({ sessionId: SESSION, durationSec: 12, turnCount: 1 });
    expect(log.aborted).toBe(aborted + 1);
    expect(order).toEqual(['reply:done', 'session:ended']);
  });

  it('an expired token on a live socket → error UNAUTHENTICATED and a disconnect (T073)', async () => {
    const socket = await joined(2);
    await new Promise((resolve) => setTimeout(resolve, 2_200));
    expect(socket.connected).toBe(true);
    const turns = log.aborted;
    const error = next<{ code: string }>(socket, 'error');
    const closed = next<string>(socket, 'disconnect');
    socket.emit('turn:text', { sessionId: SESSION, text: 'too late' });
    expect((await error).code).toBe('UNAUTHENTICATED');
    expect(await closed).toBe('io server disconnect');
    expect(log.aborted).toBe(turns);
  });

  it('a client that disconnects mid-reply aborts the call; the room is told (T073)', async () => {
    const [sender, watcher] = [await joined(), await joined()];
    const firstDelta = next(watcher, 'reply:delta');
    sender.emit('turn:text', { sessionId: SESSION, text: 'a long story' });
    await firstDelta;

    const done = next<{ state: string; message: { content: string; state: string } | null }>(
      watcher,
      'reply:done',
    );
    const aborted = log.aborted;
    sender.disconnect();
    const result = await done;
    expect(log.aborted).toBe(aborted + 1);
    expect(result.state).toBe('stopped');
    expect(result.message).toMatchObject({ content: STOPPED_TEXT, state: 'stopped' });
  });
});
