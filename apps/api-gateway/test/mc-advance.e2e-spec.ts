import 'reflect-metadata';

import { randomUUID } from 'node:crypto';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import {
  CONVERSATION_ERROR_CODES,
  ERROR_CODES,
  SERVER_EVENTS,
  SOCKET_NAMESPACE,
  ServerPayloads,
} from '@echo-lingo/contracts';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { configureApp } from '../src/setup';

import { gatewayTestEnv, signTestToken, withMemoryRateLimit } from './test-env';

// T019 (feature 009, US1/US2): `session:join` brings the plan, `mc:advance` skips the warm-up or asks
// for the host's turn, and the stream's `mc` and `ended` reach every tab.

const OWNER = randomUUID();
const SESSION = randomUUID();
const PARTNER = randomUUID();
const NOW = new Date().toISOString();

const PLAN = {
  lengthMin: 10,
  role: 'partner',
  stage: 'warmup',
  stageIndex: 1,
  stageTurns: 1,
  stageStartedAt: NOW,
  startedAt: NOW,
  endsAt: new Date(Date.now() + 600_000).toISOString(),
  warmupSkipped: false,
  hostTurnDue: null,
  practice: null,
};

const DETAIL = {
  id: SESSION,
  mode: 'free',
  status: 'open',
  cefrLevel: 'B1',
  startedAt: NOW,
  endedAt: null,
  durationSec: null,
  turnCount: 1,
  messages: [],
  plan: PLAN,
};

describe('Socket.IO /conversation mc:advance (T019)', () => {
  let app: INestApplication;
  let upstream: Server;
  let gatewayUrl: string;
  const sockets: Socket[] = [];
  const calls: Array<{ method?: string; url?: string; body: unknown }> = [];
  /** What the upstream answers to the skip and the host turn. */
  let skip: 'ok' | 'ended' = 'ok';
  let host: 'stream' | 'not-due' | 'closing' = 'stream';
  const savedEnv = { ...process.env };

  const readBody = (req: IncomingMessage) =>
    new Promise<unknown>((resolve) => {
      let text = '';
      req.on('data', (chunk: Buffer) => (text += chunk.toString()));
      req.on('end', () => resolve(text ? JSON.parse(text) : undefined));
    });

  const refuse = (res: ServerResponse, status: number, code: string) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ code, message: 'no', requestId: randomUUID() }));
  };

  function stream(res: ServerResponse, closing: boolean): void {
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const send = (event: string, data: unknown) =>
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    const plan = closing ? { ...PLAN, stage: 'closing', stageIndex: 4 } : PLAN;
    send('delta', { text: 'Thank you for talking with me.' });
    send('mc', { plan, serverNow: NOW });
    send('done', {
      message: {
        id: PARTNER,
        seq: 4,
        author: 'partner',
        content: 'Thank you for talking with me.',
        state: 'complete',
        createdAt: NOW,
      },
      turnCount: 1,
    });
    if (closing) send('ended', { durationSec: 590, turnCount: 1, targetWords: null });
    res.end();
  }

  beforeAll(async () => {
    upstream = createServer((req, res) => {
      if (req.method === 'GET') {
        const owner = Boolean(req.headers['x-user-id']) && req.url?.includes(SESSION);
        if (!owner) return refuse(res, 404, 'NOT_FOUND');
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(DETAIL));
        return;
      }
      void readBody(req).then((body) => {
        calls.push({ method: req.method, url: req.url, body });
        if (req.url?.endsWith('/mc/skip-warmup')) {
          if (skip === 'ended') return refuse(res, 409, 'SESSION_ENDED');
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ warmupSkipped: true }));
          return;
        }
        if (host === 'not-due') return refuse(res, 409, CONVERSATION_ERROR_CODES.MC_NOT_DUE);
        stream(res, host === 'closing');
      });
    });
    await new Promise<void>((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
    Object.assign(
      process.env,
      gatewayTestEnv({
        CONVERSATION_SVC_URL: url,
        RATE_LIMIT_PER_MINUTE: '1000',
        CHAT_RATE_LIMIT_PER_MINUTE: '1000',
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
    skip = 'ok';
    host = 'stream';
  });

  async function connect(learner = OWNER): Promise<Socket> {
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
    return socket;
  }

  const once = <T>(socket: Socket, event: string) =>
    new Promise<T>((resolve) => socket.once(event, resolve));

  async function joined(learner = OWNER): Promise<Socket> {
    const socket = await connect(learner);
    await socket.emitWithAck('session:join', { sessionId: SESSION });
    return socket;
  }

  it('sends mc:state to a tab that joins', async () => {
    const socket = await connect();
    const state = once<unknown>(socket, SERVER_EVENTS.MC_STATE);
    expect(await socket.emitWithAck('session:join', { sessionId: SESSION })).toEqual({ ok: true });
    const payload = ServerPayloads[SERVER_EVENTS.MC_STATE].parse(await state);
    expect(payload).toMatchObject({ sessionId: SESSION, plan: { stage: 'warmup' } });
    expect(Date.parse(payload.serverNow)).not.toBeNaN();
  });

  it('skips the warm-up through the service and tells every tab the new plan', async () => {
    const [tab1, tab2] = [await joined(), await joined()];
    const state = once<unknown>(tab2, SERVER_EVENTS.MC_STATE);
    tab1.emit('mc:advance', { sessionId: SESSION, action: 'skip_warmup' });
    expect(ServerPayloads[SERVER_EVENTS.MC_STATE].parse(await state).sessionId).toBe(SESSION);
    expect(calls).toEqual([
      { method: 'POST', url: `/sessions/${SESSION}/mc/skip-warmup`, body: undefined },
    ]);
  });

  it('answers the refusal of the skip to the sender alone', async () => {
    skip = 'ended';
    const tab = await joined();
    const error = once<{ code: string }>(tab, SERVER_EVENTS.ERROR);
    tab.emit('mc:advance', { sessionId: SESSION, action: 'skip_warmup' });
    expect((await error).code).toBe('SESSION_ENDED');
  });

  it('relays a host turn to the internal route and its plan to every tab', async () => {
    const [tab1, tab2] = [await joined(), await joined()];
    const state = once<unknown>(tab2, SERVER_EVENTS.MC_STATE);
    const done = once<unknown>(tab2, SERVER_EVENTS.REPLY_DONE);
    tab1.emit('mc:advance', { sessionId: SESSION, action: 'host_turn' });
    expect(ServerPayloads[SERVER_EVENTS.MC_STATE].parse(await state).sessionId).toBe(SESSION);
    expect(ServerPayloads[SERVER_EVENTS.REPLY_DONE].parse(await done).message?.id).toBe(PARTNER);
    expect(calls.map((c) => c.url)).toEqual([`/sessions/${SESSION}/turns/host`]);
  });

  it('passes the voice choice of the page to the host turn', async () => {
    const tab = await joined();
    const done = once<unknown>(tab, SERVER_EVENTS.REPLY_DONE);
    tab.emit('mc:advance', { sessionId: SESSION, action: 'host_turn', voice: false });
    await done;
    expect(calls[0]?.body).toEqual({ voice: false });
  });

  it('turns the ended event of a closing reply into session:ended for every tab', async () => {
    host = 'closing';
    const [tab1, tab2] = [await joined(), await joined()];
    const ended = once<unknown>(tab2, SERVER_EVENTS.SESSION_ENDED);
    tab1.emit('mc:advance', { sessionId: SESSION, action: 'host_turn' });
    expect(ServerPayloads[SERVER_EVENTS.SESSION_ENDED].parse(await ended)).toMatchObject({
      sessionId: SESSION,
      durationSec: 590,
      turnCount: 1,
    });
  });

  it('answers MC_NOT_DUE of the service to the sender', async () => {
    host = 'not-due';
    const tab = await joined();
    const error = once<{ code: string }>(tab, SERVER_EVENTS.ERROR);
    tab.emit('mc:advance', { sessionId: SESSION, action: 'host_turn' });
    expect((await error).code).toBe(CONVERSATION_ERROR_CODES.MC_NOT_DUE);
  });

  it.each([
    ['an action that does not exist', { sessionId: SESSION, action: 'end_now' }],
    ['no session id', { action: 'skip_warmup' }],
    ['a session id that is not a UUID', { sessionId: 'nope', action: 'host_turn' }],
  ])('answers VALIDATION_FAILED for %s, and calls nothing', async (_label, payload) => {
    const tab = await joined();
    const error = once<{ code: string }>(tab, SERVER_EVENTS.ERROR);
    tab.emit('mc:advance', payload);
    expect((await error).code).toBe(ERROR_CODES.VALIDATION_FAILED);
    expect(calls).toEqual([]);
  });

  it('refuses mc:advance from a tab that has not joined the session', async () => {
    const tab = await connect();
    const error = once<{ code: string }>(tab, SERVER_EVENTS.ERROR);
    tab.emit('mc:advance', { sessionId: SESSION, action: 'skip_warmup' });
    expect((await error).code).toBe(ERROR_CODES.NOT_FOUND);
    expect(calls).toEqual([]);
  });

  it.each(['turns', 'turns/audio', 'turns/image', 'turns/host'])(
    'answers 404 to the public POST /api/sessions/:id/%s',
    async (path) => {
      const res = await request(app.getHttpServer())
        .post(`/api/sessions/${SESSION}/${path}`)
        .set('authorization', `Bearer ${await signTestToken({ sub: OWNER })}`)
        .send({});
      expect(res.status).toBe(404);
      expect(calls).toEqual([]);
    },
  );
});
