import { AmqpConnectionManager } from '@golevelup/nestjs-rabbitmq';
import type { INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import pino from 'pino';

import { OutboxPublisher } from '../../src/events/outbox-publisher';
import { OutboxRelay } from '../../src/events/outbox-relay';

import type { InMemoryStore } from './in-memory-repositories';
import { inMemoryRepositories } from './in-memory-repositories';
import { TEST_ENV } from './test-env';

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
  /** What the outbox relay published (feature 015); set `failing` to simulate a broker outage. */
  events: RecordingOutboxPublisher;
  relay: OutboxRelay;
  /** Every JSON log line written by the app. */
  logLines: string[];
  close(): Promise<void>;
}

/**
 * The real user-svc HTTP stack (validation, error filter, logger, cookies) with in-memory
 * repositories, so it runs without PostgreSQL. Call once per test file, in `beforeAll`; `env`
 * overrides TEST_ENV (e.g. GOOGLE_ISSUER of a mock provider).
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
  const events = new RecordingOutboxPublisher();
  let builder = Test.createTestingModule({ imports: [AppModule] })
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
    events,
    relay: app.get(OutboxRelay),
    logLines,
    async close() {
      await app.close();
      spy.mockRestore();
      process.env = savedEnv;
    },
  };
}

/** The `el_rt=…` Set-Cookie line of a response, if any. */
export function refreshCookieOf(headers: Record<string, unknown>): string | undefined {
  return ([] as string[])
    .concat((headers['set-cookie'] as string[] | string | undefined) ?? [])
    .find((c) => c.startsWith('el_rt='));
}

/** `el_rt=<value>` for a Cookie request header. */
export function cookiePair(setCookie: string | undefined): string {
  return setCookie?.split(';')[0] ?? '';
}
