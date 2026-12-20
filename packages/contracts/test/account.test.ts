import { describe, expect, it } from 'vitest';

import {
  ACCOUNT_CONFIRMATION_LIMITS,
  ACCOUNT_ERROR_CODES,
  createEnvelope,
  DeleteAccountRequest,
  parseEvent,
  ROUTING_KEYS,
  UserDeleted,
} from '../src/index.js';

// T001 (feature 015): the typed confirmation and the `user.deleted` event.

const USER_ID = '7d0e8c1e-3d7b-4d7a-9a55-0c2b9a1f6b10';

describe('DeleteAccountRequest', () => {
  it('accepts a password alone or an e-mail alone', () => {
    expect(DeleteAccountRequest.parse({ password: 'Secret123' })).toEqual({
      password: 'Secret123',
    });
    expect(DeleteAccountRequest.parse({ confirmEmail: 'a@b.co' })).toEqual({
      confirmEmail: 'a@b.co',
    });
  });

  it('rejects none of the fields and both of them', () => {
    expect(DeleteAccountRequest.safeParse({}).success).toBe(false);
    expect(DeleteAccountRequest.safeParse({ password: 'x', confirmEmail: 'a@b.co' }).success).toBe(
      false,
    );
  });

  it('rejects unknown keys and wrong types', () => {
    expect(DeleteAccountRequest.safeParse({ password: 'x', extra: 1 }).success).toBe(false);
    expect(DeleteAccountRequest.safeParse({ password: 12345 }).success).toBe(false);
  });

  it('keeps the length bounds', () => {
    const { password, email } = ACCOUNT_CONFIRMATION_LIMITS;
    expect(DeleteAccountRequest.safeParse({ password: '' }).success).toBe(false);
    expect(DeleteAccountRequest.safeParse({ password: 'a'.repeat(password.max) }).success).toBe(
      true,
    );
    expect(DeleteAccountRequest.safeParse({ password: 'a'.repeat(password.max + 1) }).success).toBe(
      false,
    );
    expect(DeleteAccountRequest.safeParse({ confirmEmail: 'ab' }).success).toBe(false);
    expect(
      DeleteAccountRequest.safeParse({ confirmEmail: 'a'.repeat(email.max + 1) }).success,
    ).toBe(false);
  });
});

describe('ACCOUNT_ERROR_CODES', () => {
  it('names the confirmation failure', () => {
    expect(ACCOUNT_ERROR_CODES.ACCOUNT_CONFIRMATION_INVALID).toBe('ACCOUNT_CONFIRMATION_INVALID');
  });
});

describe('user.deleted event', () => {
  it('carries only the learner id', () => {
    expect(UserDeleted.parse({ userId: USER_ID })).toEqual({ userId: USER_ID });
    expect(UserDeleted.safeParse({ userId: USER_ID, email: 'a@b.co' }).success).toBe(false);
    expect(UserDeleted.safeParse({ userId: 'nope' }).success).toBe(false);
  });

  it('round-trips through an envelope', () => {
    const envelope = createEnvelope(ROUTING_KEYS.USER_DELETED, { userId: USER_ID });
    expect(envelope.type).toBe('user.deleted');
    expect(envelope.version).toBe(1);
    expect(parseEvent(JSON.parse(JSON.stringify(envelope)))).toEqual(envelope);
  });
});
