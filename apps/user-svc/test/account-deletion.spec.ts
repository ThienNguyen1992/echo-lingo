import { ACCOUNT_ERROR_CODES, ERROR_CODES, ROUTING_KEYS, parseEvent } from '@echo-lingo/contracts';
import type { DeleteAccountRequest } from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { OutboxRelay } from '@echo-lingo/nest-common/messaging';
import { Logger } from '@nestjs/common';

import { AccountDeletionService } from '../src/account/account-deletion.service';
import { PasswordHasher } from '../src/auth/password-hasher';
import { Email } from '../src/domain/email';

import {
  InMemoryOutboxRepository,
  InMemoryStore,
  InMemoryUserRepository,
} from './support/in-memory-repositories';
import { RecordingOutboxPublisher } from './support/test-app';

// T004 (feature 015): the typed confirmation, the atomic deletion + outbox row, and no secrets in logs.

class FakeHasher extends PasswordHasher {
  hash(password: string): Promise<string> {
    return Promise.resolve(`hash:${password}`);
  }
  verify(hash: string, password: string): Promise<boolean> {
    return Promise.resolve(hash === `hash:${password}`);
  }
}

const PASSWORD = 'mat-khau-bi-mat-123';
const EMAIL = 'an.nguyen@example.com';

async function setup() {
  const store = new InMemoryStore();
  const users = new InMemoryUserRepository(store);
  const publisher = new RecordingOutboxPublisher();
  const relay = new OutboxRelay(new InMemoryOutboxRepository(store), publisher, {
    intervalMs: 60_000,
  });
  const service = new AccountDeletionService(users, new FakeHasher(), relay);
  const withPassword = await users.create({
    email: Email.parse(EMAIL),
    passwordHash: await new FakeHasher().hash(PASSWORD),
    emailVerified: false,
    displayName: 'An',
  });
  const googleOnly = await users.create({
    email: Email.parse('lan.google@example.com'),
    passwordHash: null,
    emailVerified: true,
    displayName: 'Lan',
  });
  return { store, users, publisher, relay, service, withPassword, googleOnly };
}

const refused = async (promise: Promise<unknown>) => {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ApiException);
  return error as ApiException;
};

describe('AccountDeletionService', () => {
  let logged: string[];

  beforeEach(() => {
    logged = [];
    for (const method of ['log', 'warn', 'error', 'debug', 'verbose'] as const) {
      jest.spyOn(Logger.prototype, method).mockImplementation((...args: unknown[]) => {
        logged.push(JSON.stringify(args));
      });
    }
  });
  afterEach(() => jest.restoreAllMocks());

  it('deletes a password account with the right password and stores one user.deleted row', async () => {
    const { store, users, publisher, service, withPassword } = await setup();
    publisher.failing = true; // the broker is down: the row stays pending

    await service.delete(withPassword.id, { password: PASSWORD });

    expect(await users.findById(withPassword.id)).toBeNull();
    expect(store.outbox).toHaveLength(1);
    const [row] = store.outbox;
    if (!row) throw new Error('no outbox row');
    expect(row.publishedAt).toBeNull();
    const event = parseEvent(row.envelope);
    expect(event.type).toBe(ROUTING_KEYS.USER_DELETED);
    expect(event.payload).toEqual({ userId: withPassword.id });
    expect(row.eventId).toBe(event.eventId);
  });

  it('deletes a Google-only account when it types its own e-mail, ignoring case and spaces', async () => {
    const { users, store, service, googleOnly } = await setup();

    await service.delete(googleOnly.id, { confirmEmail: '  Lan.Google@Example.com ' });

    expect(await users.findById(googleOnly.id)).toBeNull();
    expect(store.outbox).toHaveLength(1);
  });

  it.each<[string, DeleteAccountRequest]>([
    ['wrong password', { password: 'sai-mat-khau' }],
    ['an e-mail for an account with a password', { confirmEmail: EMAIL }],
  ])('refuses %s with 403 and changes nothing', async (_name, body) => {
    const { users, store, service, withPassword } = await setup();

    const error = await refused(service.delete(withPassword.id, body));

    expect(error.getStatus()).toBe(403);
    expect(error.code).toBe(ACCOUNT_ERROR_CODES.ACCOUNT_CONFIRMATION_INVALID);
    expect(await users.findById(withPassword.id)).not.toBeNull();
    expect(store.outbox).toHaveLength(0);
  });

  it.each<[string, DeleteAccountRequest]>([
    ['another e-mail', { confirmEmail: 'someone.else@example.com' }],
    ['a password for an account without one', { password: PASSWORD }],
  ])('refuses %s for a Google-only account', async (_name, body) => {
    const { users, store, service, googleOnly } = await setup();

    const error = await refused(service.delete(googleOnly.id, body));

    expect(error.code).toBe(ACCOUNT_ERROR_CODES.ACCOUNT_CONFIRMATION_INVALID);
    expect(await users.findById(googleOnly.id)).not.toBeNull();
    expect(store.outbox).toHaveLength(0);
  });

  it('gives the same answer whichever part of the confirmation is wrong', async () => {
    const { service, withPassword, googleOnly } = await setup();

    const a = await refused(service.delete(withPassword.id, { password: 'sai' }));
    const b = await refused(service.delete(googleOnly.id, { confirmEmail: 'x@y.co' }));

    expect(a.message).toBe(b.message);
    expect(a.getStatus()).toBe(b.getStatus());
  });

  it('answers 401 for an account that no longer exists', async () => {
    const { service, withPassword } = await setup();
    await service.delete(withPassword.id, { password: PASSWORD });

    const error = await refused(service.delete(withPassword.id, { password: PASSWORD }));

    expect(error.getStatus()).toBe(401);
    expect(error.code).toBe(ERROR_CODES.UNAUTHENTICATED);
  });

  it('removes nothing when the outbox row cannot be stored', async () => {
    const { store, users, service, withPassword } = await setup();
    store.failOutboxWrite = true;

    await expect(service.delete(withPassword.id, { password: PASSWORD })).rejects.toThrow(
      'outbox write failed',
    );

    expect(await users.findById(withPassword.id)).not.toBeNull();
    expect(store.outbox).toHaveLength(0);
  });

  it('asks the relay to publish right after the deletion', async () => {
    const { publisher, service, relay, withPassword } = await setup();

    await service.delete(withPassword.id, { password: PASSWORD });
    await relay.kick();

    expect(publisher.published).toHaveLength(1);
  });

  it('never writes the password or the e-mail to a log line (SC-006)', async () => {
    const { service, withPassword, googleOnly } = await setup();

    await refused(service.delete(withPassword.id, { password: 'sai-mat-khau' }));
    await service.delete(withPassword.id, { password: PASSWORD });
    await service.delete(googleOnly.id, { confirmEmail: 'lan.google@example.com' });

    const all = logged.join('\n');
    expect(logged.length).toBeGreaterThan(0);
    for (const secret of [PASSWORD, 'sai-mat-khau', EMAIL, 'lan.google@example.com']) {
      expect(all).not.toContain(secret);
    }
  });
});
