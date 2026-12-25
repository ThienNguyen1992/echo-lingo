import { randomBytes, randomUUID } from 'node:crypto';

import { Email } from '../src/domain/email';
import type { IdentityRepository } from '../src/persistence/identity.repository';
import {
  IdentityAlreadyLinkedError,
  PrismaIdentityRepository,
} from '../src/persistence/identity.repository';
import { PrismaService } from '../src/persistence/prisma.service';
import { PrismaProfileRepository } from '../src/persistence/profile.repository';
import { PrismaRefreshTokenRepository } from '../src/persistence/refresh-token.repository';
import { EmailAlreadyUsedError, PrismaUserRepository } from '../src/persistence/user.repository';

// The Prisma adapters against a real, migrated user_db (`npm run test:int --workspace=user-svc`,
// run by the CI docker job after `prisma migrate deploy`). USER_DB_TEST_URL is required.

const url = process.env['USER_DB_TEST_URL'];
if (!url) throw new Error('USER_DB_TEST_URL is required for the integration tests');

describe('Prisma repositories on PostgreSQL', () => {
  const prisma = new PrismaService({ USER_DB_URL: url });
  const users = new PrismaUserRepository(prisma);
  const profiles = new PrismaProfileRepository(prisma);
  const tokens = new PrismaRefreshTokenRepository(prisma);
  const identities: IdentityRepository = new PrismaIdentityRepository(prisma);
  const tokenHash = () => randomBytes(32).toString('hex');
  const unique = () => Email.parse(`int-${randomUUID()}@example.com`);

  afterAll(() => prisma.$disconnect());

  const newUser = (email = unique()) =>
    users.create({ email, passwordHash: 'hash', emailVerified: false, displayName: 'Int Test' });

  it('creates a user with its default profile in one go', async () => {
    const user = await newUser();
    expect(user.profile).toMatchObject({
      displayName: 'Int Test',
      cefrLevel: null,
      goals: [],
      preferredVoice: 'af_heart',
      speechRate: 'normal',
      saveRecordings: true,
      correctionMode: 'balanced',
      memoryEnabled: null,
      nativeLanguage: 'vi',
      onboardingCompleted: false,
    });
    expect(user.passwordChangedAt).toBeInstanceOf(Date);
    expect(await users.findById(user.id)).toMatchObject({ id: user.id, identities: [] });
  });

  it('enforces one account per email, also for concurrent sign-ups', async () => {
    const email = unique();
    const results = await Promise.allSettled([newUser(email), newUser(email)]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find((r) => r.status === 'rejected');
    expect(rejected?.reason).toBeInstanceOf(EmailAlreadyUsedError);
  });

  it('updates the profile (goals enum array, level)', async () => {
    const user = await newUser();
    const profile = await profiles.update(user.id, {
      cefrLevel: 'B2',
      goals: ['travel', 'ielts_speaking'],
      onboardingCompleted: true,
    });
    expect(profile).toMatchObject({ cefrLevel: 'B2', goals: ['travel', 'ielts_speaking'] });
  });

  it('rotates a refresh token once, and revokes all tokens of a user', async () => {
    const user = await newUser();
    const familyId = randomUUID();
    const expiresAt = new Date(Date.now() + 60_000);
    const next = () => ({ userId: user.id, familyId, tokenHash: tokenHash(), expiresAt });
    const first = await tokens.create(next());

    const [a, b] = await Promise.all([
      tokens.rotate(first.id, next()),
      tokens.rotate(first.id, next()),
    ]);
    expect([a, b].filter(Boolean)).toHaveLength(1);
    expect((await tokens.findByHash(first.tokenHash))?.replacedById).toBe((a ?? b)?.id);

    expect(await tokens.revokeAllForUser(user.id, new Date())).toBe(2);
    expect(await tokens.revokeAllForUser(user.id, new Date())).toBe(0);
  });

  it('links one Google identity per account and per Google subject', async () => {
    const user = await newUser();
    const sub = randomUUID();
    await identities.link({
      userId: user.id,
      provider: 'google',
      providerSubject: sub,
      emailAtLink: 'g@example.com',
    });
    expect(await identities.findBySubject('google', sub)).toMatchObject({ userId: user.id });
    await expect(
      identities.link({
        userId: user.id,
        provider: 'google',
        providerSubject: randomUUID(),
        emailAtLink: 'g@example.com',
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
    const other = await newUser();
    await expect(
      identities.link({
        userId: other.id,
        provider: 'google',
        providerSubject: sub,
        emailAtLink: 'g@example.com',
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('creates a Google account with its identity in one go', async () => {
    const email = unique();
    const sub = randomUUID();
    const user = await identities.createWithIdentity(
      { email, passwordHash: null, emailVerified: true, displayName: 'Google User' },
      { provider: 'google', providerSubject: sub, emailAtLink: email.value },
    );
    expect(user).toMatchObject({ passwordHash: null, emailVerified: true });
    expect(user.identities).toEqual([expect.objectContaining({ providerSubject: sub })]);
    await expect(
      identities.createWithIdentity(
        { email: unique(), passwordHash: null, emailVerified: true, displayName: 'Other' },
        { provider: 'google', providerSubject: sub, emailAtLink: 'x@example.com' },
      ),
    ).rejects.toBeInstanceOf(EmailAlreadyUsedError);
  });

  it('links Google to a password account in one transaction (research R5)', async () => {
    const user = await newUser();
    await tokens.create({
      userId: user.id,
      familyId: randomUUID(),
      tokenHash: tokenHash(),
      expiresAt: new Date(Date.now() + 60_000),
    });
    const at = new Date();
    const sub = randomUUID();
    const linked = await identities.linkToAccount({
      userId: user.id,
      identity: { provider: 'google', providerSubject: sub, emailAtLink: user.email },
      fill: { avatarUrl: 'https://lh3.googleusercontent.com/a/x' },
      at,
    });
    expect(linked).toMatchObject({
      emailVerified: true,
      passwordHash: null,
      profile: { displayName: 'Int Test', avatarUrl: 'https://lh3.googleusercontent.com/a/x' },
    });
    expect(linked.identities.map((i) => i.providerSubject)).toEqual([sub]);
    expect(await tokens.revokeAllForUser(user.id, at)).toBe(0);

    // A second link (another subject, or the same subject elsewhere) changes nothing.
    const other = await newUser();
    await expect(
      identities.linkToAccount({
        userId: other.id,
        identity: { provider: 'google', providerSubject: sub, emailAtLink: other.email },
        fill: { displayName: 'Changed' },
        at,
      }),
    ).rejects.toBeInstanceOf(IdentityAlreadyLinkedError);
    expect(await users.findById(other.id)).toMatchObject({
      passwordHash: 'hash',
      emailVerified: false,
      profile: { displayName: 'Int Test' },
    });
  });
});
