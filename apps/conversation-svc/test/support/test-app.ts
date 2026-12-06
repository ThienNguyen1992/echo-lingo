import type { CefrLevel } from '@echo-lingo/contracts';
import { AmqpConnectionManager } from '@golevelup/nestjs-rabbitmq';
import type { INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import pino from 'pino';

import { OutboxPublisher } from '../../src/events/outbox-publisher';
import { LearnerProfileClient } from '../../src/learners/learner-profile.client';

import type { InMemoryStore } from './in-memory-repositories';
import { inMemoryRepositories } from './in-memory-repositories';
import { TEST_ENV } from './test-env';

/** LearnerProfileClient without user-svc: every learner has `level` (change it per test). */
export class FakeLearnerProfileClient {
  currentLevel: CefrLevel = 'B1';

  level(): Promise<CefrLevel> {
    return Promise.resolve(this.currentLevel);
  }
}

/** OutboxPublisher without RabbitMQ: records what the relay sent; set `failing` to refuse. */
export class RecordingOutboxPublisher extends OutboxPublisher {
  published: unknown[] = [];
  failing = false;

  publish(envelope: unknown): Promise<void> {
    if (this.failing) return Promise.reject(new Error('broker down'));
    this.published.push(envelope);
    return Promise.resolve();
  }
}

export interface TestApp {
  app: INestApplication;
  store: InMemoryStore;
  learners: FakeLearnerProfileClient;
  events: RecordingOutboxPublisher;
  /** Every JSON log line written by the app. */
  logLines: string[];
  close(): Promise<void>;
}

/**
 * The real conversation-svc HTTP stack with in-memory repositories, a fake learner profile and
 * the fake model (LLM_PROVIDER=fake), so it runs without PostgreSQL, user-svc or a key. Call once
 * per test file, in `beforeAll`; `env` overrides TEST_ENV.
 */
export async function createTestApp(env: Record<string, string> = {}): Promise<TestApp> {
  const savedEnv = { ...process.env };
  Object.assign(process.env, TEST_ENV, env);
  const logLines: string[] = [];
  // The logger writes to pino.destination(1); capture it instead. AppModule is loaded after the
  // spy because the logger module is created when AppModule is evaluated.
  const spy = jest
    .spyOn(pino, 'destination')
    .mockReturnValue({ write: (line: string) => logLines.push(line) } as never);
  const { AppModule } = jest.requireActual<{ AppModule: Type<unknown> }>('../../src/app.module');

  const fakes = inMemoryRepositories();
  const learners = new FakeLearnerProfileClient();
  const events = new RecordingOutboxPublisher();
  let builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(LearnerProfileClient)
    .useValue(learners)
    .overrideProvider(OutboxPublisher)
    .useValue(events)
    // No RabbitMQ: an empty connection manager, so nothing connects and shutdown is instant.
    .overrideProvider(AmqpConnectionManager)
    .useValue(new AmqpConnectionManager());
  for (const [token, fake] of fakes.providers) {
    builder = builder.overrideProvider(token).useValue(fake);
  }
  const app = (await builder.compile()).createNestApplication();
  await app.init();

  return {
    app,
    store: fakes.store,
    learners,
    events,
    logLines,
    async close() {
      await app.close();
      spy.mockRestore();
      process.env = savedEnv;
    },
  };
}
