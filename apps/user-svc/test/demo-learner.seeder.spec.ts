import type { PasswordHasher } from '../src/auth/password-hasher';
import { Email } from '../src/domain/email';
import { DemoLearnerSeeder } from '../src/seed/demo-learner.seeder';

import {
  InMemoryProfileRepository,
  InMemoryStore,
  InMemoryUserRepository,
} from './support/in-memory-repositories';

// T023: the demo learner is created once, already onboarded, and never blocks startup.

const hasher: PasswordHasher = {
  hash: (password) => Promise.resolve(`hashed:${password}`),
  verify: (hash, password) => Promise.resolve(hash === `hashed:${password}`),
};

function seeder(
  config: { DEMO_EMAIL?: string; DEMO_PASSWORD?: string },
  store = new InMemoryStore(),
) {
  const users = new InMemoryUserRepository(store);
  return {
    store,
    users,
    seeder: new DemoLearnerSeeder(config, users, new InMemoryProfileRepository(store), hasher),
  };
}

describe('DemoLearnerSeeder', () => {
  const demo = { DEMO_EMAIL: 'Demo@EchoLingo.test', DEMO_PASSWORD: 'demo-password' };

  it('creates the demo learner, onboarded at B1', async () => {
    const { seeder: s, users } = seeder(demo);
    await expect(s.seed()).resolves.toBe('created');
    const user = await users.findByEmail(Email.parse('demo@echolingo.test'));
    expect(user?.passwordHash).toBe('hashed:demo-password');
    expect(user?.profile).toMatchObject({
      displayName: 'Demo Learner',
      cefrLevel: 'B1',
      goals: ['everyday_conversation'],
      onboardingCompleted: true,
    });
  });

  it('is idempotent', async () => {
    const { seeder: s, store } = seeder(demo);
    await s.seed();
    await expect(s.seed()).resolves.toBe('exists');
    expect(store.users.size).toBe(1);
  });

  it('does nothing unless both settings are set', async () => {
    await expect(seeder({ DEMO_EMAIL: demo.DEMO_EMAIL }).seeder.seed()).resolves.toBe('skipped');
    await expect(seeder({}).seeder.seed()).resolves.toBe('skipped');
  });

  it('only logs a warning when the database is down', async () => {
    const { seeder: s, users } = seeder(demo);
    jest.spyOn(users, 'findByEmail').mockRejectedValue(new Error('connect ECONNREFUSED'));
    await expect(s.onApplicationBootstrap()).resolves.toBeUndefined();
  });
});
