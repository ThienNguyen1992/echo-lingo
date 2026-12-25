import 'reflect-metadata';

import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { Server, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

import { SOCKET_NAMESPACE } from '@echo-lingo/contracts';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';

import { AppModule } from '../src/app.module';
import { configureApp } from '../src/setup';

import { gatewayTestEnv, signTestToken, withMemoryRateLimit } from './test-env';

// T042 (feature 004, US2): the reply's sentences and audio reach the room in order, and the
// replay stream is passed through the proxy as it is produced (not held until the end).
// T067 (US4): `turn:cancel` during a spoken reply closes the upstream call and no more audio goes on.

const SESSION = randomUUID();
const MESSAGE = randomUUID();
const message = (seq: number, author: 'learner' | 'partner', content: string) => ({
  id: randomUUID(),
  seq,
  author,
  content,
  state: 'complete',
  createdAt: new Date().toISOString(),
  hasRecording: false,
  audioDurationMs: null,
});

describe('reply:sentence, reply:audio and the replay stream', () => {
  let app: INestApplication;
  let upstream: Server;
  let gatewayUrl: string;
  let turnBody = '';
  /** The spoken story of T067: how many sentences the upstream made, and whether the call closed. */
  const story = { made: 0, closed: false };
  /** Lets a test decide when the replay's second line is produced. */
  let releaseSecondLine: () => void = () => undefined;
  const sockets: Socket[] = [];
  const savedEnv = { ...process.env };

  beforeAll(async () => {
    upstream = createServer((req, res) => {
      if (req.method === 'GET' && req.url?.endsWith('/speech')) return replay(res);
      if (req.method === 'GET') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('{}');
        return;
      }
      let body = '';
      req.on('data', (chunk: Buffer) => (body += chunk.toString()));
      req.on('end', () => {
        turnBody = body;
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        const send = (event: string, data: unknown) =>
          res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        if (body.includes('spoken story')) return spokenStory(res, send);
        send('accepted', { learnerMessage: message(2, 'learner', 'hi') });
        send('delta', { text: 'Nice! Which team?' });
        send('sentence', { index: 0, text: 'Nice!' });
        send('sentence', { index: 1, text: 'Which team?' });
        send('audio', {
          index: 0,
          audioBase64: Buffer.from('a0').toString('base64'),
          mime: 'audio/ogg',
        });
        send('audio', { index: 1, audioBase64: null, mime: 'audio/ogg' });
        send('done', { message: message(3, 'partner', 'Nice! Which team?'), turnCount: 1 });
        res.end();
      });
    });
    /** A long reply: one more sentence with its audio every 60 ms until the gateway closes the call. */
    function spokenStory(res: ServerResponse, send: (event: string, data: unknown) => void): void {
      story.made = 0;
      story.closed = false;
      send('accepted', { learnerMessage: message(2, 'learner', 'spoken story') });
      const timer = setInterval(() => {
        const index = story.made;
        story.made += 1;
        send('sentence', { index, text: `Sentence ${index}.` });
        send('audio', {
          index,
          audioBase64: Buffer.from('a').toString('base64'),
          mime: 'audio/ogg',
        });
      }, 60);
      res.on('close', () => {
        clearInterval(timer);
        story.closed = true;
      });
    }

    function replay(res: ServerResponse): void {
      res.writeHead(200, { 'content-type': 'application/x-ndjson' });
      const line = (index: number, text: string) =>
        `${JSON.stringify({ index, text, audioBase64: null, mime: 'audio/ogg' })}\n`;
      res.write(line(0, 'First.'));
      releaseSecondLine = () => {
        res.write(line(1, 'Second.'));
        res.end();
      };
    }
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

  async function joined(token: string): Promise<Socket> {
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
    await socket.emitWithAck('session:join', { sessionId: SESSION });
    return socket;
  }

  it('relays sentences and their audio in order to every socket of the session, voice passed on', async () => {
    const token = await signTestToken({ sub: randomUUID() });
    const sender = await joined(token);
    const otherTab = await joined(token);
    const seen: string[][] = [[], []];
    const payloads: unknown[] = [];
    sender.onAny((event: string) => seen[0]?.push(event));
    otherTab.onAny((event: string, payload: unknown) => {
      seen[1]?.push(event);
      if (event === 'reply:audio' || event === 'reply:sentence') payloads.push([event, payload]);
    });
    const done = new Promise((resolve) => otherTab.once('reply:done', resolve));
    sender.emit('turn:text', { sessionId: SESSION, text: 'hi', voice: false });
    await done;
    await new Promise((resolve) => setTimeout(resolve, 50));

    const expected = [
      'turn:accepted',
      'reply:delta',
      'reply:sentence',
      'reply:sentence',
      'reply:audio',
      'reply:audio',
      'reply:done',
    ];
    expect(seen[0]).toEqual(expected);
    expect(seen[1]).toEqual(expected);
    expect(payloads).toEqual([
      ['reply:sentence', { index: 0, text: 'Nice!' }],
      ['reply:sentence', { index: 1, text: 'Which team?' }],
      [
        'reply:audio',
        { index: 0, audioBase64: Buffer.from('a0').toString('base64'), mime: 'audio/ogg' },
      ],
      ['reply:audio', { index: 1, audioBase64: null, mime: 'audio/ogg' }],
    ]);
    expect(JSON.parse(turnBody)).toEqual({ text: 'hi', voice: false });
  });

  it('turn:cancel during a spoken reply closes the upstream call and no more audio is relayed', async () => {
    const sender = await joined(await signTestToken({ sub: randomUUID() }));
    let audioSeen = 0;
    sender.on('reply:audio', () => (audioSeen += 1));
    const firstAudio = new Promise((resolve) => sender.once('reply:audio', resolve));
    sender.emit('turn:text', { sessionId: SESSION, text: 'spoken story', voice: true });
    await firstAudio;

    const cancelledAt = Date.now();
    sender.emit('turn:cancel', { sessionId: SESSION });
    while (!story.closed && Date.now() - cancelledAt < 1000) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(story.closed).toBe(true);
    // What was already on its way when the learner pressed may still arrive; wait for it …
    await new Promise((resolve) => setTimeout(resolve, 150));
    const settled = audioSeen;
    const madeAtClose = story.made;
    // … and after that nothing more is made or relayed.
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(audioSeen).toBe(settled);
    expect(story.made).toBe(madeAtClose);
  });

  it('passes the replay stream through as it is produced', async () => {
    const token = await signTestToken({ sub: randomUUID() });
    const res = await fetch(`${gatewayUrl}/api/sessions/${SESSION}/messages/${MESSAGE}/speech`, {
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/x-ndjson');
    const reader = (res.body as ReadableStream<Uint8Array>).getReader();
    const decoder = new TextDecoder();

    // The first line is here while the upstream has not produced the second one yet.
    let text = '';
    while (!text.includes('\n')) {
      const { value, done } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
    }
    expect(JSON.parse(text.split('\n')[0] ?? '')).toMatchObject({ index: 0, text: 'First.' });
    expect(text).not.toContain('Second.');

    releaseSecondLine();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
    }
    const lines = text.split('\n').filter(Boolean);
    expect(lines.map((l) => (JSON.parse(l) as { index: number }).index)).toEqual([0, 1]);
  });

  it('refuses the replay without a token', async () => {
    const res = await fetch(`${gatewayUrl}/api/sessions/${SESSION}/messages/${MESSAGE}/speech`);
    expect(res.status).toBe(401);
  });
});
