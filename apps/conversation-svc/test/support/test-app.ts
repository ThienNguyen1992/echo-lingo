import type { CefrLevel } from '@echo-lingo/contracts';
import type { INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import pino from 'pino';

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

export interface TestApp {
  app: INestApplication;
  store: InMemoryStore;
  learners: FakeLearnerProfileClient;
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
  let builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(LearnerProfileClient)
    .useValue(learners);
  for (const [token, fake] of fakes.providers) {
    builder = builder.overrideProvider(token).useValue(fake);
  }
  const app = (await builder.compile()).createNestApplication();
  await app.init();

  return {
    app,
    store: fakes.store,
    learners,
    logLines,
    async close() {
      await app.close();
      spy.mockRestore();
      process.env = savedEnv;
    },
  };
}
