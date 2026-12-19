import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';

import {
  ROUTING_KEYS,
  SERVER_EVENTS,
  SOCKET_NAMESPACE,
  createEnvelope,
} from '@echo-lingo/contracts';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';

import { AppModule } from '../src/app.module';
import { ReportReadyConsumer } from '../src/conversation/report-ready.consumer';
import { configureApp } from '../src/setup';

import { gatewayTestEnv, signTestToken, withMemoryRateLimit } from './test-env';

const LEARNER_A = '11111111-1111-4111-8111-111111111111';
const LEARNER_B = '22222222-2222-4222-8222-222222222222';

function waitForEvent<T>(socket: Socket, event: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out waiting for ${event}`)), 2000);
    socket.once(event, (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

describe('api-gateway report:ready push (FB-12)', () => {
  let app: INestApplication;
  let gatewayUrl: string;
  let consumer: ReportReadyConsumer;
  const sockets: Socket[] = [];
  const savedEnv = { ...process.env };

  beforeAll(async () => {
    Object.assign(process.env, gatewayTestEnv());
    const moduleRef = await withMemoryRateLimit(
      Test.createTestingModule({ imports: [AppModule] }),
    ).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    gatewayUrl = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
    consumer = app.get(ReportReadyConsumer);
  });

  afterAll(async () => {
    for (const socket of sockets) socket.disconnect();
    await app.close();
    process.env = savedEnv;
  });

  async function connectedTab(userId: string): Promise<Socket> {
    const token = await signTestToken({ sub: userId });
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

  it('pushes report:ready to every open tab of the learner and never to other learners', async () => {
    const [tab1, tab2, stranger] = await Promise.all([
      connectedTab(LEARNER_A),
      connectedTab(LEARNER_A),
      connectedTab(LEARNER_B),
    ]);

    const strangerReceived: unknown[] = [];
    stranger.on(SERVER_EVENTS.REPORT_READY, (data: unknown) => strangerReceived.push(data));

    const p1 = waitForEvent<{ sessionId: string }>(tab1, SERVER_EVENTS.REPORT_READY);
    const p2 = waitForEvent<{ sessionId: string }>(tab2, SERVER_EVENTS.REPORT_READY);
    const sessionId = randomUUID();

    consumer.onReportReady(
      createEnvelope(ROUTING_KEYS.SESSION_REPORT_READY, {
        userId: LEARNER_A,
        sessionId,
        wpm: 92,
        correctionCount: 3,
        pronunciationAvg: 81.5,
      }),
    );

    expect(await p1).toEqual({ sessionId });
    expect(await p2).toEqual({ sessionId });
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(strangerReceived).toEqual([]);
  });
});
