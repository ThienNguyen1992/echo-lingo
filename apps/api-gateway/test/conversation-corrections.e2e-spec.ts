import 'reflect-metadata';

import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { ServerPayloads, SERVER_EVENTS, SOCKET_NAMESPACE } from '@echo-lingo/contracts';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';

import { AppModule } from '../src/app.module';
import { configureApp } from '../src/setup';

import { gatewayTestEnv, signTestToken, withMemoryRateLimit } from './test-env';

// T025 (feature 012, US1): the gateway relays the `corrections` stream event as `reply:corrections`
// to every tab of the session when it comes, here while the partner is still writing (T067).

const OWNER = randomUUID();
const SESSION = randomUUID();
const LEARNER_MESSAGE = randomUUID();

const message = (
  seq: number,
  author: 'learner' | 'partner',
  content: string,
  id = randomUUID(),
) => ({
  id,
  seq,
  author,
  content,
  state: 'complete',
  createdAt: new Date().toISOString(),
});

const CARD = {
  id: randomUUID(),
  messageId: LEARNER_MESSAGE,
  kind: 'grammar',
  category: 'tense',
  said: 'Yesterday I go to the supermarket.',
  wrong: 'I go',
  corrected: 'Yesterday I went to the supermarket.',
  natural: 'I went grocery shopping yesterday.',
  explanationVi: 'Dùng quá khứ đơn khi nói về việc đã xảy ra.',
  dismissed: false,
};

describe('Socket.IO /conversation corrections relay (T025)', () => {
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
      req.resume();
      req.on('end', () => {
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        const send = (event: string, data: unknown) =>
          res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        send('accepted', {
          learnerMessage: message(2, 'learner', CARD.said, LEARNER_MESSAGE),
        });
        send('delta', { text: 'Oh, ' });
        send('corrections', { messageId: LEARNER_MESSAGE, cards: [CARD], hiddenCount: 0 });
        send('delta', { text: 'nice!' });
        send('done', { message: message(3, 'partner', 'Oh, nice!'), turnCount: 1 });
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

  const once = <T>(socket: Socket, event: string) =>
    new Promise<T>((resolve) => socket.once(event, resolve));

  /** Every event of the turn, in the order this socket received it. */
  function record(socket: Socket): string[] {
    const seen: string[] = [];
    for (const event of ['turn:accepted', 'reply:delta', 'reply:corrections', 'reply:done']) {
      socket.on(event, () => void seen.push(event));
    }
    return seen;
  }

  it('sends reply:corrections to every tab, in the middle of the reply', async () => {
    const token = await signTestToken({ sub: OWNER });
    const [tab1, tab2] = [await connected(token), await connected(token)];
    await tab1.emitWithAck('session:join', { sessionId: SESSION });
    await tab2.emitWithAck('session:join', { sessionId: SESSION });
    const order1 = record(tab1);
    const order2 = record(tab2);
    const cards1 = once<unknown>(tab1, SERVER_EVENTS.REPLY_CORRECTIONS);
    const cards2 = once<unknown>(tab2, SERVER_EVENTS.REPLY_CORRECTIONS);
    const done = once(tab2, SERVER_EVENTS.REPLY_DONE);
    tab1.emit('turn:text', { sessionId: SESSION, text: CARD.said });

    for (const payload of [await cards1, await cards2]) {
      const parsed = ServerPayloads[SERVER_EVENTS.REPLY_CORRECTIONS].parse(payload);
      expect(parsed.sessionId).toBe(SESSION);
      expect(parsed.messageId).toBe(LEARNER_MESSAGE);
      expect(parsed.hiddenCount).toBe(0);
      expect(parsed.cards).toEqual([CARD]);
    }
    await done;
    for (const order of [order1, order2]) {
      expect(order).toEqual([
        'turn:accepted',
        'reply:delta',
        'reply:corrections',
        'reply:delta',
        'reply:done',
      ]);
    }
  });
});
