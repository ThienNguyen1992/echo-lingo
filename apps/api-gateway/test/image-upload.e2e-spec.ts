import 'reflect-metadata';

import { randomUUID } from 'node:crypto';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import {
  CONVERSATION_ERROR_CODES,
  ERROR_CODES,
  IMAGE_ERROR_CODES,
  SERVER_EVENTS,
  SOCKET_NAMESPACE,
} from '@echo-lingo/contracts';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';

import { AppModule } from '../src/app.module';
import { configureApp } from '../src/setup';

import { gatewayTestEnv, signTestToken, withMemoryRateLimit } from './test-env';

// T056 (feature 007, US4): `image:upload` is checked in the gateway, then forwarded as multipart to the turn
// route with the learner's voice choice; a refused photo sends nothing upstream; the per-learner message limit,
// one reply at a time and Stop apply as for text.

const OWNER = randomUUID();
const SESSION = randomUUID();
const CHAT_LIMIT = 4;
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

describe('Socket.IO /conversation image:upload (T056)', () => {
  let app: INestApplication;
  let upstream: Server;
  let gatewayUrl: string;
  const sockets: Socket[] = [];
  const calls: Array<{ url?: string; type?: string; raw: string }> = [];
  const held: ServerResponse[] = [];
  let upstreamAborted = 0;
  const savedEnv = { ...process.env };

  const readRaw = (req: IncomingMessage) =>
    new Promise<string>((resolve) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => resolve(Buffer.concat(chunks).toString('latin1')));
    });

  beforeAll(async () => {
    upstream = createServer((req, res) => {
      if (req.method === 'GET') {
        const owner = Boolean(req.headers['x-user-id']) && req.url?.includes(SESSION);
        res.writeHead(owner ? 200 : 404, { 'content-type': 'application/json' });
        res.end(owner ? '{}' : JSON.stringify({ code: 'NOT_FOUND', message: 'no' }));
        return;
      }
      void readRaw(req).then((raw) => {
        calls.push({ url: req.url, type: req.headers['content-type'], raw });
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        if (raw.includes('hold-open')) {
          held.push(res);
          res.on('close', () => (upstreamAborted += 1));
          res.write(`event: delta\ndata: ${JSON.stringify({ text: 'Hmm' })}\n\n`);
          return;
        }
        res.write(
          `event: done\ndata: ${JSON.stringify({
            message: {
              id: randomUUID(),
              seq: 4,
              author: 'partner',
              content: 'I can see a lake.',
              state: 'complete',
              createdAt: new Date().toISOString(),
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
      gatewayTestEnv({
        CONVERSATION_SVC_URL: url,
        RATE_LIMIT_PER_MINUTE: '1000',
        CHAT_RATE_LIMIT_PER_MINUTE: String(CHAT_LIMIT),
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
    for (const res of held) res.end();
    await app.close();
    upstream.closeAllConnections();
    await new Promise((resolve) => upstream.close(resolve));
    process.env = savedEnv;
  });

  beforeEach(() => {
    calls.length = 0;
  });

  async function joined(user = OWNER): Promise<Socket> {
    const socket = io(`${gatewayUrl}${SOCKET_NAMESPACE}`, {
      auth: { token: await signTestToken({ sub: user }) },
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

  async function refusal(payload: Record<string, unknown>): Promise<string> {
    const socket = await joined();
    const error = once<{ code: string }>(socket, SERVER_EVENTS.ERROR);
    socket.emit('image:upload', payload);
    const { code } = await error;
    expect(calls).toHaveLength(0);
    return code;
  }

  it('forwards a valid photo as multipart with the caption and the voice choice', async () => {
    const owner = await joined();
    const done = once<{ message: { content: string } }>(owner, SERVER_EVENTS.REPLY_DONE);
    owner.emit('image:upload', {
      sessionId: SESSION,
      image: JPEG,
      mime: 'image/jpeg',
      text: 'My lake trip',
      voice: false,
    });
    expect((await done).message.content).toBe('I can see a lake.');
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(`/sessions/${SESSION}/turns/image`);
    expect(calls[0]?.type).toMatch(/^multipart\/form-data; boundary=/);
    const raw = calls[0]?.raw ?? '';
    expect(raw).toContain('name="image"');
    expect(raw).toContain('name="text"');
    expect(raw).toContain('My lake trip');
    expect(raw).toMatch(/name="voice"\r\n\r\nfalse/);
    expect(raw).toContain('\xff\xd8\xff\xe0');
  });

  it('refuses missing bytes, more than 5 MB and a type outside the three, before anything is sent', async () => {
    expect(await refusal({ sessionId: SESSION, mime: 'image/jpeg' })).toBe(
      IMAGE_ERROR_CODES.IMAGE_UNREADABLE,
    );
    expect(await refusal({ sessionId: SESSION, image: new Uint8Array(0), mime: 'image/png' })).toBe(
      IMAGE_ERROR_CODES.IMAGE_UNREADABLE,
    );
    expect(
      await refusal({
        sessionId: SESSION,
        image: new Uint8Array(5 * 1024 * 1024 + 1),
        mime: 'image/jpeg',
      }),
    ).toBe(IMAGE_ERROR_CODES.IMAGE_TOO_LARGE);
    expect(await refusal({ sessionId: SESSION, image: JPEG, mime: 'application/pdf' })).toBe(
      IMAGE_ERROR_CODES.IMAGE_UNSUPPORTED,
    );
    expect(await refusal({ sessionId: SESSION, image: JPEG, mime: 'image/gif' })).toBe(
      IMAGE_ERROR_CODES.IMAGE_UNSUPPORTED,
    );
  });

  it('refuses a caption over 1,000 characters and a bad session id', async () => {
    expect(
      await refusal({ sessionId: SESSION, image: JPEG, mime: 'image/png', text: 'a'.repeat(1001) }),
    ).toBe(ERROR_CODES.VALIDATION_FAILED);
    expect(await refusal({ sessionId: 'not-a-uuid', image: JPEG, mime: 'image/png' })).toBe(
      ERROR_CODES.VALIDATION_FAILED,
    );
  });

  it('refuses a photo for a conversation the socket did not join', async () => {
    const socket = await joined();
    const error = once<{ code: string }>(socket, SERVER_EVENTS.ERROR);
    socket.emit('image:upload', { sessionId: randomUUID(), image: JPEG, mime: 'image/png' });
    expect((await error).code).toBe(ERROR_CODES.NOT_FOUND);
    expect(calls).toHaveLength(0);
  });

  it('takes one reply at a time and stops the photo reply on Stop', async () => {
    const socket = await joined();
    const delta = once(socket, SERVER_EVENTS.REPLY_DELTA);
    socket.emit('image:upload', {
      sessionId: SESSION,
      image: JPEG,
      mime: 'image/jpeg',
      text: 'hold-open',
    });
    await delta;
    const busy = once<{ code: string }>(socket, SERVER_EVENTS.ERROR);
    socket.emit('image:upload', { sessionId: SESSION, image: JPEG, mime: 'image/jpeg' });
    expect((await busy).code).toBe(CONVERSATION_ERROR_CODES.REPLY_IN_PROGRESS);
    expect(calls).toHaveLength(1);
    const before = upstreamAborted;
    const stopped = once<{ state: string }>(socket, SERVER_EVENTS.REPLY_DONE);
    socket.emit('turn:cancel', { sessionId: SESSION });
    expect((await stopped).state).toBe('stopped');
    expect(upstreamAborted).toBeGreaterThan(before);
  });

  it('counts photos in the per-learner message limit', async () => {
    const learner = randomUUID();
    const socket = io(`${gatewayUrl}${SOCKET_NAMESPACE}`, {
      auth: { token: await signTestToken({ sub: learner }) },
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
    });
    sockets.push(socket);
    await new Promise<void>((resolve) => socket.once('connect', resolve));
    // A session this learner owns: the fake upstream answers any id that contains SESSION.
    await socket.emitWithAck('session:join', { sessionId: SESSION });
    for (let sent = 0; sent < CHAT_LIMIT; sent += 1) {
      const done = once(socket, SERVER_EVENTS.REPLY_DONE);
      socket.emit('image:upload', { sessionId: SESSION, image: JPEG, mime: 'image/jpeg' });
      await done;
    }
    const limited = once<{ code: string }>(socket, SERVER_EVENTS.ERROR);
    socket.emit('image:upload', { sessionId: SESSION, image: JPEG, mime: 'image/jpeg' });
    expect((await limited).code).toBe(ERROR_CODES.RATE_LIMITED);
    expect(calls).toHaveLength(CHAT_LIMIT);
  });
});
