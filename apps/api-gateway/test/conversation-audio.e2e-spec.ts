import 'reflect-metadata';

import { randomUUID } from 'node:crypto';
import type { IncomingHttpHeaders, Server } from 'node:http';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { AUDIO_MAX_BYTES, SOCKET_NAMESPACE } from '@echo-lingo/contracts';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';

import { AppModule } from '../src/app.module';
import { configureApp } from '../src/setup';

import { gatewayTestEnv, signTestToken, withMemoryRateLimit } from './test-env';

// T026 (feature 004, US1): a spoken turn goes from the socket to conversation-svc as multipart,
// and its transcript and reply come back to every socket of the session.

const SESSION = randomUUID();
const message = (seq: number, author: 'learner' | 'partner', content: string) => ({
  id: randomUUID(),
  seq,
  author,
  content,
  state: 'complete',
  createdAt: new Date().toISOString(),
  hasRecording: false,
  audioDurationMs: author === 'learner' ? 1200 : null,
});

interface Call {
  url?: string;
  headers: IncomingHttpHeaders;
  body: Buffer;
}

describe('Socket.IO /conversation: turn:audio (contracts/voice-api.md)', () => {
  let app: INestApplication;
  let upstream: Server;
  let gatewayUrl: string;
  const calls: Call[] = [];
  const sockets: Socket[] = [];
  const savedEnv = { ...process.env };

  beforeAll(async () => {
    // A fake conversation-svc: any learner owns the session; turns answer the SSE stream.
    upstream = createServer((req, res) => {
      if (req.method === 'GET') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('{}');
        return;
      }
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        calls.push({ url: req.url, headers: req.headers, body: Buffer.concat(chunks) });
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        const send = (event: string, data: unknown) =>
          res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        if (req.url?.endsWith('/audio') && Buffer.concat(chunks).includes('unclear')) {
          send('repeat', {
            text: 'Could you say that again?',
            audioBase64: null,
            mime: 'audio/ogg',
            attempts: 2,
          });
          res.end();
          return;
        }
        if (req.url?.endsWith('/audio')) {
          send('transcript', { text: 'I like football', durationMs: 1200 });
        }
        send('accepted', { learnerMessage: message(2, 'learner', 'I like football') });
        send('delta', { text: 'Nice! ' });
        send('delta', { text: 'Which team?' });
        send('done', { message: message(3, 'partner', 'Nice! Which team?'), turnCount: 1 });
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

  /** A joined socket of a fresh learner (own chat-limit counter). */
  async function joined(): Promise<Socket> {
    const socket = io(`${gatewayUrl}${SOCKET_NAMESPACE}`, {
      auth: { token: await signTestToken({ sub: randomUUID() }) },
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
    });
    sockets.push(socket);
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', resolve);
      socket.once('connect_error', reject);
    });
    const ack = (await socket.emitWithAck('session:join', { sessionId: SESSION })) as {
      ok: boolean;
    };
    expect(ack.ok).toBe(true);
    return socket;
  }

  const next = <T>(socket: Socket, event: string) =>
    new Promise<T>((resolve) => socket.once(event, resolve));

  const audio = (bytes = 2048) => new Uint8Array(bytes).fill(7).buffer;

  it('forwards valid audio as multipart and relays transcript → accepted → delta → done', async () => {
    const socket = await joined();
    const events: string[] = [];
    socket.onAny((event: string) => events.push(event));
    const transcript = next<{ text: string }>(socket, 'turn:transcript');
    const done = next<{ state: string; turnCount: number }>(socket, 'reply:done');
    socket.emit('turn:audio', {
      sessionId: SESSION,
      audio: audio(),
      mime: 'audio/webm;codecs=opus',
      voice: false,
    });

    expect(await transcript).toEqual({ text: 'I like football' });
    expect(await done).toMatchObject({ state: 'complete', turnCount: 1 });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(events).toEqual([
      'turn:transcript',
      'turn:accepted',
      'reply:delta',
      'reply:delta',
      'reply:done',
    ]);

    const call = calls.at(-1);
    expect(call?.url).toBe(`/sessions/${SESSION}/turns/audio`);
    expect(call?.headers['content-type']).toMatch(/^multipart\/form-data; boundary=/);
    expect(call?.headers['x-user-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(call?.headers['x-request-id']).toMatch(/^[A-Za-z0-9-]{8,64}$/);
    const form = call?.body.toString('latin1') ?? '';
    expect(form).toContain('name="audio"');
    expect(form).toMatch(/content-type: audio\/webm;codecs=opus/i);
    expect(form).toMatch(/name="voice"\r\n\r\nfalse/);
    // The recording itself, byte for byte, is in the body.
    expect(call?.body.includes(Buffer.alloc(2048, 7))).toBe(true);
  });

  it('relays a not-understood recording as turn:repeat only, nothing else follows', async () => {
    const socket = await joined();
    const events: string[] = [];
    socket.onAny((event: string) => events.push(event));
    const repeat = next<{ text: string; attempts: number }>(socket, 'turn:repeat');
    socket.emit('turn:audio', {
      sessionId: SESSION,
      audio: new TextEncoder().encode('unclear noise').buffer,
      mime: 'audio/webm',
    });
    expect(await repeat).toEqual({
      text: 'Could you say that again?',
      audioBase64: null,
      mime: 'audio/ogg',
      attempts: 2,
    });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(events).toEqual(['turn:repeat']); // no turn:accepted, no reply:*, no error
  });

  it('refuses audio over 10 MB with AUDIO_TOO_LARGE and sends nothing upstream', async () => {
    const socket = await joined();
    const before = calls.length;
    const error = next<{ code: string; sessionId?: string }>(socket, 'error');
    socket.emit('turn:audio', {
      sessionId: SESSION,
      audio: audio(AUDIO_MAX_BYTES + 1),
      mime: 'audio/webm',
    });
    expect(await error).toMatchObject({ code: 'AUDIO_TOO_LARGE', sessionId: SESSION });
    expect(calls).toHaveLength(before);
  });

  it('refuses a MIME type outside the list with AUDIO_INVALID', async () => {
    const socket = await joined();
    const before = calls.length;
    for (const mime of ['video/mp4', 'text/plain', 'audio/flac', '']) {
      const error = next<{ code: string }>(socket, 'error');
      socket.emit('turn:audio', { sessionId: SESSION, audio: audio(), mime });
      expect((await error).code).toBe('AUDIO_INVALID');
    }
    expect(calls).toHaveLength(before);
  });

  it('refuses an empty or malformed message', async () => {
    const socket = await joined();
    const before = calls.length;
    const empty = next<{ code: string }>(socket, 'error');
    socket.emit('turn:audio', {
      sessionId: SESSION,
      audio: new ArrayBuffer(0),
      mime: 'audio/webm',
    });
    expect((await empty).code).toBe('AUDIO_INVALID');

    const noSession = next<{ code: string }>(socket, 'error');
    socket.emit('turn:audio', { audio: audio(), mime: 'audio/webm' });
    expect((await noSession).code).toBe('VALIDATION_FAILED');

    const notBinary = next<{ code: string }>(socket, 'error');
    socket.emit('turn:audio', { sessionId: SESSION, audio: 'not audio', mime: 'audio/webm' });
    expect((await notBinary).code).toBe('AUDIO_INVALID');
    expect(calls).toHaveLength(before);
  });

  it('forwards the voice flag of a typed turn too', async () => {
    const socket = await joined();
    const done = next(socket, 'reply:done');
    socket.emit('turn:text', { sessionId: SESSION, text: 'hello', voice: false });
    await done;
    const call = calls.at(-1);
    expect(call?.url).toBe(`/sessions/${SESSION}/turns`);
    expect(JSON.parse(call?.body.toString() ?? '{}')).toEqual({ text: 'hello', voice: false });
  });

  it('counts audio and text turns together against the chat limit (3 in this test)', async () => {
    const socket = await joined();
    for (const kind of ['audio', 'text', 'audio']) {
      const done = next(socket, 'reply:done');
      if (kind === 'audio') {
        socket.emit('turn:audio', { sessionId: SESSION, audio: audio(), mime: 'audio/webm' });
      } else {
        socket.emit('turn:text', { sessionId: SESSION, text: 'hi' });
      }
      await done;
    }
    const before = calls.length;
    const limited = next<{ code: string }>(socket, 'error');
    socket.emit('turn:audio', { sessionId: SESSION, audio: audio(), mime: 'audio/webm' });
    expect((await limited).code).toBe('RATE_LIMITED');
    const limitedText = next<{ code: string }>(socket, 'error');
    socket.emit('turn:text', { sessionId: SESSION, text: 'one more' });
    expect((await limitedText).code).toBe('RATE_LIMITED');
    expect(calls).toHaveLength(before);
  });

  it('answers NOT_FOUND when the socket has not joined the session', async () => {
    const socket = io(`${gatewayUrl}${SOCKET_NAMESPACE}`, {
      auth: { token: await signTestToken() },
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
    });
    sockets.push(socket);
    await next(socket, 'connect');
    const error = next<{ code: string }>(socket, 'error');
    socket.emit('turn:audio', { sessionId: SESSION, audio: audio(), mime: 'audio/webm' });
    expect((await error).code).toBe('NOT_FOUND');
  });
});
