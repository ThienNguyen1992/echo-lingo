import 'reflect-metadata';

import { randomUUID } from 'node:crypto';
import type { IncomingMessage, Server } from 'node:http';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import {
  ERROR_CODES,
  SERVER_EVENTS,
  SOCKET_NAMESPACE,
  ServerPayloads,
} from '@echo-lingo/contracts';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';

import { AppModule } from '../src/app.module';
import { configureApp } from '../src/setup';

import { gatewayTestEnv, signTestToken, withMemoryRateLimit } from './test-env';

// T038 (feature 006, US3): `video:watched` is validated, counted in the same per-learner limit as
// `turn:text`, relayed to the follow-up route, and a bad payload answers `error`.

const OWNER = randomUUID();
const SESSION = randomUUID();
const MESSAGE = randomUUID();
const PARTNER = randomUUID();

const FOLLOW_UP_MESSAGE = {
  id: PARTNER,
  seq: 4,
  author: 'partner',
  content: 'What surprised you most?',
  state: 'complete',
  createdAt: new Date().toISOString(),
};

describe('Socket.IO /conversation video:watched (T038)', () => {
  let app: INestApplication;
  let upstream: Server;
  let gatewayUrl: string;
  const sockets: Socket[] = [];
  const calls: Array<{ url?: string; body: unknown }> = [];
  /** What the follow-up route answers; `conflict` makes it refuse like a card that was done. */
  let followUp: 'stream' | 'conflict' = 'stream';
  const savedEnv = { ...process.env };

  const readBody = (req: IncomingMessage) =>
    new Promise<unknown>((resolve) => {
      let text = '';
      req.on('data', (chunk: Buffer) => (text += chunk.toString()));
      req.on('end', () => resolve(text ? JSON.parse(text) : undefined));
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
        if (followUp === 'conflict') {
          res.writeHead(409, { 'content-type': 'application/json' });
          res.end(
            JSON.stringify({
              code: 'FOLLOW_UP_DONE',
              message: 'This video already had its question',
              requestId: randomUUID(),
            }),
          );
          return;
        }
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        const send = (event: string, data: unknown) =>
          res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        send('delta', { text: 'What surprised you most?' });
        send('done', { message: FOLLOW_UP_MESSAGE, turnCount: 2 });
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

  beforeEach(() => {
    calls.length = 0;
    followUp = 'stream';
  });

  async function joined(learner = OWNER): Promise<Socket> {
    const socket = io(`${gatewayUrl}${SOCKET_NAMESPACE}`, {
      auth: { token: await signTestToken({ sub: learner }) },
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

  const watched = { sessionId: SESSION, messageId: MESSAGE, videoId: 'dQw4w9WgXcQ' };

  it('relays a watched video to the follow-up route and the reply to every tab', async () => {
    const [tab1, tab2] = [await joined(), await joined()];
    const delta = once<unknown>(tab2, SERVER_EVENTS.REPLY_DELTA);
    const done = once<unknown>(tab2, SERVER_EVENTS.REPLY_DONE);
    tab1.emit('video:watched', { ...watched, voice: false });

    expect(ServerPayloads[SERVER_EVENTS.REPLY_DELTA].parse(await delta).text).toContain(
      'surprised',
    );
    const final = ServerPayloads[SERVER_EVENTS.REPLY_DONE].parse(await done);
    expect(final.message?.id).toBe(PARTNER);
    expect(calls).toEqual([
      {
        url: `/sessions/${SESSION}/video-follow-ups`,
        body: { messageId: MESSAGE, videoId: 'dQw4w9WgXcQ', voice: false },
      },
    ]);
  });

  it.each([
    ['no video id', { sessionId: SESSION, messageId: MESSAGE }],
    ['a video id that is not one', { ...watched, videoId: 'x y' }],
    ['a message id that is not a UUID', { ...watched, messageId: 'nope' }],
  ])('answers error VALIDATION_FAILED for %s, and calls nothing', async (_label, payload) => {
    const tab = await joined();
    const error = once<{ code: string }>(tab, SERVER_EVENTS.ERROR);
    tab.emit('video:watched', payload);
    expect((await error).code).toBe(ERROR_CODES.VALIDATION_FAILED);
    expect(calls).toEqual([]);
  });

  it('answers the refusal of the follow-up route (a second call for the same card) to the sender', async () => {
    followUp = 'conflict';
    const tab = await joined();
    const error = once<{ code: string }>(tab, SERVER_EVENTS.ERROR);
    tab.emit('video:watched', watched);
    expect((await error).code).toBe('FOLLOW_UP_DONE');
  });

  it('counts a watched video in the same per-learner limit as turn:text', async () => {
    const learner = randomUUID();
    const tab = await joined(learner);
    const done = () => once(tab, SERVER_EVENTS.REPLY_DONE);
    for (const send of [
      () => tab.emit('turn:text', { sessionId: SESSION, text: 'one' }),
      () => tab.emit('video:watched', watched),
      () => tab.emit('turn:text', { sessionId: SESSION, text: 'three' }),
    ]) {
      const finished = done();
      send();
      await finished;
    }
    const error = once<{ code: string }>(tab, SERVER_EVENTS.ERROR);
    tab.emit('video:watched', watched);
    expect((await error).code).toBe(ERROR_CODES.RATE_LIMITED);
  });
});
