import { AccountLinkingService } from '../src/auth/google/account-linking.service';
import type { ExternalIdentity } from '../src/auth/google/external-identity-provider';
import { Email } from '../src/domain/email';
import type { UserWithProfile } from '../src/persistence/records';

import {
  InMemoryIdentityRepository,
  InMemoryRefreshTokenRepository,
  InMemoryStore,
  InMemoryUserRepository,
} from './support/in-memory-repositories';

// T054 (FR-023–FR-026, research R5): which account a Google identity signs in to.

const NOW = new Date('2026-12-05T10:00:00Z');
const PICTURE = 'https://lh3.googleusercontent.com/a/photo';

function setup() {
  const store = new InMemoryStore();
  const users = new InMemoryUserRepository(store);
  const identities = new InMemoryIdentityRepository(store);
  const tokens = new InMemoryRefreshTokenRepository(store);
  const service = new AccountLinkingService(users, identities);
  const passwordAccount = (email: string, displayName: string) =>
    users.create({
      email: Email.parse(email),
      passwordHash: 'argon2-hash',
      emailVerified: false,
      displayName,
    });
  const session = (userId: string) =>
    tokens.create({
      userId,
      familyId: crypto.randomUUID(),
      tokenHash: crypto.randomUUID(),
      expiresAt: new Date(NOW.getTime() + 86_400_000),
    });
  return { store, users, service, passwordAccount, session };
}

const google = (overrides: Partial<ExternalIdentity> = {}): ExternalIdentity => ({
  provider: 'google',
  subject: 'google-sub-1',
  email: 'Lan@Example.com',
  name: 'Lan Nguyen',
  picture: PICTURE,
  ...overrides,
});

describe('AccountLinkingService', () => {
  it('creates a new account: no password, email verified, name and picture from Google', async () => {
    const { service, store } = setup();
    const { user, outcome } = await service.resolve(google(), NOW);
    expect(outcome).toBe('created');
    expect(user).toMatchObject({
      email: 'lan@example.com',
      passwordHash: null,
      emailVerified: true,
      profile: { displayName: 'Lan Nguyen', avatarUrl: PICTURE, onboardingCompleted: false },
    });
    expect(user.identities).toEqual([
      expect.objectContaining({
        provider: 'google',
        providerSubject: 'google-sub-1',
        emailAtLink: 'lan@example.com',
      }),
    ]);
    expect(store.users.size).toBe(1);
  });

  it('uses the email local part when Google sends no name', async () => {
    const { service } = setup();
    const { user } = await service.resolve(google({ name: null, picture: null }), NOW);
    expect(user.profile).toMatchObject({ displayName: 'lan', avatarUrl: null });
  });

  it('signs in again by `sub`, even after the Google email changed', async () => {
    const { service, store } = setup();
    const first = await service.resolve(google(), NOW);
    const again = await service.resolve(
      google({ email: 'lan.new@example.com', name: 'Someone Else' }),
      NOW,
    );
    expect(again.outcome).toBe('signed_in');
    expect(again.user.id).toBe(first.user.id);
    // FR-025: later sign-ins never write the profile.
    expect(again.user.profile.displayName).toBe('Lan Nguyen');
    expect(again.user.email).toBe('lan@example.com');
    expect(store.users.size).toBe(1);
  });

  describe('linking to an existing password account (FR-024)', () => {
    async function linked(displayName: string) {
      const ctx = setup();
      const account = await ctx.passwordAccount('lan@example.com', displayName);
      ctx.store.profiles.set(account.id, {
        ...account.profile,
        cefrLevel: 'B1',
        goals: ['travel'],
        onboardingCompleted: true,
      });
      await ctx.session(account.id);
      await ctx.session(account.id);
      const result = await ctx.service.resolve(google(), NOW);
      return { ...ctx, account, result };
    }

    it('keeps the account and its learning data, verifies the email, ends the password', async () => {
      const { account, result, store } = await linked('lan');
      expect(result.outcome).toBe('linked');
      expect(result.user.id).toBe(account.id);
      expect(result.user).toMatchObject({
        emailVerified: true,
        passwordHash: null,
        passwordChangedAt: NOW,
        profile: { cefrLevel: 'B1', goals: ['travel'], onboardingCompleted: true },
      });
      expect(result.user.identities.map((i) => i.providerSubject)).toEqual(['google-sub-1']);
      expect(store.users.size).toBe(1);
    });

    it('ends every other session of the account', async () => {
      const { account, store } = await linked('lan');
      // Deleted, not revoked: an old cookie is then just unknown (no reuse alarm, research R3).
      expect([...store.tokens.values()].filter((t) => t.userId === account.id)).toEqual([]);
    });

    it('fills the default name and the empty picture from Google', async () => {
      const { result } = await linked('lan');
      expect(result.user.profile).toMatchObject({ displayName: 'Lan Nguyen', avatarUrl: PICTURE });
    });

    it('keeps a name the learner chose', async () => {
      const { result } = await linked('Cô Lan');
      expect(result.user.profile).toMatchObject({ displayName: 'Cô Lan', avatarUrl: PICTURE });
    });
  });

  it('refuses an email already linked to a different Google identity (FR-026)', async () => {
    const { service, store } = setup();
    const first = await service.resolve(google(), NOW);
    await expect(service.resolve(google({ subject: 'google-sub-2' }), NOW)).rejects.toMatchObject({
      code: 'GOOGLE_IDENTITY_CONFLICT',
    });
    const user = store.full(first.user.id) as UserWithProfile;
    expect(user.identities).toHaveLength(1);
  });

  it('two first sign-ins at once link a single identity', async () => {
    const { service, passwordAccount, store } = setup();
    const account = await passwordAccount('lan@example.com', 'lan');
    const results = await Promise.all([
      service.resolve(google(), NOW),
      service.resolve(google(), NOW),
    ]);
    expect(results.map((r) => r.outcome).sort()).toEqual(['linked', 'signed_in']);
    expect(results.every((r) => r.user.id === account.id)).toBe(true);
    expect([...store.identities.values()]).toHaveLength(1);
  });

  it('two first sign-ins of a new Google user create a single account', async () => {
    const { service, store } = setup();
    const results = await Promise.all([
      service.resolve(google(), NOW),
      service.resolve(google(), NOW),
    ]);
    expect(results.map((r) => r.outcome).sort()).toEqual(['created', 'signed_in']);
    expect(store.users.size).toBe(1);
    expect(store.identities.size).toBe(1);
  });
});
