import { randomUUID } from 'node:crypto';

import type { ApiException } from '@echo-lingo/nest-common';

import { hashRefreshToken, SessionService } from '../src/auth/session.service';

import { InMemoryRefreshTokenRepository, InMemoryStore } from './support/in-memory-repositories';

// T024: data-model.md RefreshToken state transitions.

const DAY = 24 * 60 * 60 * 1000;
const T0 = new Date('2026-12-04T08:00:00Z');
const later = (ms: number) => new Date(T0.getTime() + ms);

function setup() {
  const store = new InMemoryStore();
  return {
    store,
    sessions: new SessionService(new InMemoryRefreshTokenRepository(store), {
      record: jest.fn(),
    } as never),
  };
}

const codeOf = async (promise: Promise<unknown>) => {
  const error = (await promise.then(
    () => undefined,
    (e: unknown) => e,
  )) as ApiException | undefined;
  return { status: error?.getStatus(), code: error?.code };
};

describe('SessionService', () => {
  const userId = randomUUID();

  it('issues an opaque token valid 7 days and stores only its SHA-256', async () => {
    const { store, sessions } = setup();
    const issued = await sessions.start(userId, T0);
    expect(issued.token).toMatch(/^[A-Za-z0-9_-]{43}$/); // 256 random bits, base64url
    expect(issued.expiresAt).toEqual(later(7 * DAY));
    const [row] = [...store.tokens.values()];
    expect(row?.tokenHash).toBe(hashRefreshToken(issued.token));
    expect(JSON.stringify([...store.tokens.values()])).not.toContain(issued.token);
  });

  it('rotates: the old token is replaced, the new one expires 7 days after the refresh', async () => {
    const { store, sessions } = setup();
    const first = await sessions.start(userId, T0);
    const rotated = await sessions.rotate(first.token, later(3 * DAY));
    expect(rotated.userId).toBe(userId);
    expect(rotated.refreshToken.token).not.toBe(first.token);
    expect(rotated.refreshToken.expiresAt).toEqual(later(10 * DAY)); // sliding window

    const rows = [...store.tokens.values()];
    const old = rows.find((t) => t.tokenHash === hashRefreshToken(first.token));
    const next = rows.find((t) => t.tokenHash === hashRefreshToken(rotated.refreshToken.token));
    expect(old?.replacedById).toBe(next?.id);
    expect(next?.familyId).toBe(old?.familyId);
  });

  it('keeps a session alive as long as it is used within 7 days', async () => {
    const { sessions } = setup();
    let token = (await sessions.start(userId, T0)).token;
    for (let day = 6; day <= 30; day += 6) {
      token = (await sessions.rotate(token, later(day * DAY))).refreshToken.token;
    }
    await expect(sessions.rotate(token, later(36 * DAY))).resolves.toMatchObject({ userId });
  });

  it('refuses an expired, unknown or missing token with 401 SESSION_EXPIRED', async () => {
    const { sessions } = setup();
    const first = await sessions.start(userId, T0);
    const expired = { status: 401, code: 'SESSION_EXPIRED' };
    expect(await codeOf(sessions.rotate(first.token, later(7 * DAY)))).toEqual(expired);
    expect(await codeOf(sessions.rotate('never-issued', T0))).toEqual(expired);
    expect(await codeOf(sessions.rotate(undefined, T0))).toEqual(expired);
  });

  it('treats a replayed (already rotated) token as theft: revokes everything, SESSION_REUSED', async () => {
    const { store, sessions } = setup();
    const first = await sessions.start(userId, T0);
    const otherDevice = await sessions.start(userId, T0);
    const rotated = await sessions.rotate(first.token, later(DAY));

    expect(await codeOf(sessions.rotate(first.token, later(DAY + 1)))).toEqual({
      status: 401,
      code: 'SESSION_REUSED',
    });
    expect([...store.tokens.values()].every((t) => t.revokedAt)).toBe(true);
    // The thief's and the learner's newer tokens are dead too.
    for (const token of [rotated.refreshToken.token, otherDevice.token]) {
      expect((await codeOf(sessions.rotate(token, later(DAY + 2)))).code).toBe('SESSION_REUSED');
    }
  });

  it('treats a revoked (signed-out) token as reuse', async () => {
    const { sessions } = setup();
    const first = await sessions.start(userId, T0);
    await sessions.end(first.token, later(1000));
    expect((await codeOf(sessions.rotate(first.token, later(2000)))).code).toBe('SESSION_REUSED');
  });

  it('signs out idempotently: unknown, missing and already revoked tokens are fine', async () => {
    const { store, sessions } = setup();
    const first = await sessions.start(userId, T0);
    await sessions.end(first.token, later(1000));
    await sessions.end(first.token, later(2000));
    await sessions.end('never-issued');
    await sessions.end(undefined);
    expect([...store.tokens.values()][0]?.revokedAt).toEqual(later(1000));
  });

  it('only one of two concurrent refreshes with the same token wins', async () => {
    const { sessions } = setup();
    const first = await sessions.start(userId, T0);
    const results = await Promise.allSettled([
      sessions.rotate(first.token, later(1000)),
      sessions.rotate(first.token, later(1000)),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  });
});
