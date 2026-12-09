import 'reflect-metadata';

import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';

import { AUDIO_MAX_BYTES, SOCKET_NAMESPACE } from '@echo-lingo/contracts';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';

import { AppModule } from '../src/app.module';
import { MAX_SOCKET_PAYLOAD_BYTES } from '../src/conversation/io-adapter';
import { configureApp } from '../src/setup';

import { gatewayTestEnv, signTestToken, withMemoryRateLimit } from './test-env';

// T022 (feature 004, research R4): the socket takes a recording of up to 10 MB in one message,
// instead of socket.io's 1 MB default, and still drops anything far above that.

describe('conversation socket payload limit', () => {
  let app: INestApplication;
  let gatewayUrl: string;
  const sockets: Socket[] = [];
  const savedEnv = { ...process.env };

  beforeAll(async () => {
    Object.assign(process.env, gatewayTestEnv({ RATE_LIMIT_PER_MINUTE: '1000' }));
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
    process.env = savedEnv;
  });

  async function connected(): Promise<Socket> {
    const socket = io(`${gatewayUrl}${SOCKET_NAMESPACE}`, {
      auth: { token: await signTestToken() },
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

  /** The socket still answers: a message went through, the connection was not closed. */
  const alive = async (socket: Socket) =>
    (await socket.timeout(3000).emitWithAck('session:join', { sessionId: randomUUID() })) as {
      ok: boolean;
    };

  it('allows 10 MB of audio plus the envelope', () => {
    expect(MAX_SOCKET_PAYLOAD_BYTES).toBeGreaterThan(AUDIO_MAX_BYTES);
    expect(MAX_SOCKET_PAYLOAD_BYTES).toBe(11 * 1024 * 1024);
  });

  it('accepts a 5 MB binary payload without closing the connection', async () => {
    const socket = await connected();
    socket.emit('turn:audio', {
      sessionId: randomUUID(),
      audio: new Uint8Array(5 * 1024 * 1024).buffer,
      mime: 'audio/webm',
    });
    await expect(alive(socket)).resolves.toMatchObject({ ok: false });
    expect(socket.connected).toBe(true);
  });

  it('drops a connection that sends far more than the limit', async () => {
    const socket = await connected();
    const closed = new Promise<string>((resolve) => socket.once('disconnect', resolve));
    socket.emit('turn:audio', {
      sessionId: randomUUID(),
      audio: new Uint8Array(MAX_SOCKET_PAYLOAD_BYTES + 1024).buffer,
      mime: 'audio/webm',
    });
    await expect(closed).resolves.toBeDefined();
    expect(socket.connected).toBe(false);
  });
});
