import { randomUUID } from 'node:crypto';

import { DEFAULT_VOICE_ID } from '@echo-lingo/contracts';
import type { AuthProvider } from '@echo-lingo/contracts';

import type { Email } from '../../src/domain/email';
import type {
  AccountLink,
  ExternalAccount,
  NewIdentity,
} from '../../src/persistence/identity.repository';
import {
  IdentityAlreadyLinkedError,
  IdentityRepository,
} from '../../src/persistence/identity.repository';
import type { ProfileChanges } from '../../src/persistence/profile.repository';
import { ProfileRepository } from '../../src/persistence/profile.repository';
import type { AttemptToRecord, RecordOutcome } from '../../src/persistence/progress.repository';
import { ProgressRepository } from '../../src/persistence/progress.repository';
import type {
  IdentityRecord,
  ProfileRecord,
  RefreshTokenRecord,
  UserRecord,
  UserWithProfile,
} from '../../src/persistence/records';
import type { NewRefreshToken } from '../../src/persistence/refresh-token.repository';
import { RefreshTokenRepository } from '../../src/persistence/refresh-token.repository';
import type { NewUser } from '../../src/persistence/user.repository';
import { EmailAlreadyUsedError, UserRepository } from '../../src/persistence/user.repository';

/**
 * In-memory adapters of the repository ports, with the same rules as the database (unique email,
 * unique token hash). Lets the HTTP tests run without PostgreSQL; the Prisma adapters are tested
 * against a real database in persistence.int-spec.ts.
 */
export class InMemoryStore {
  users = new Map<string, UserRecord>();
  profiles = new Map<string, ProfileRecord>();
  tokens = new Map<string, RefreshTokenRecord>();
  identities = new Map<string, IdentityRecord>();
  processedEvents = new Set<string>();
  progressDays = new Map<string, { attempts: number; average: number }>();
  groupScores = new Map<string, AttemptToRecord['scores'] & { category: string; scoredAt: Date }>();

  full(userId: string): UserWithProfile | null {
    const user = this.users.get(userId);
    const profile = this.profiles.get(userId);
    if (!user || !profile) return null;
    const identities = [...this.identities.values()].filter((i) => i.userId === userId);
    return { ...user, profile: { ...profile }, identities };
  }
}

export class InMemoryUserRepository extends UserRepository {
  constructor(private readonly store: InMemoryStore) {
    super();
  }

  findById(id: string) {
    return Promise.resolve(this.store.full(id));
  }

  findByEmail(email: Email) {
    const user = [...this.store.users.values()].find((u) => u.email === email.value);
    return Promise.resolve(user ? this.store.full(user.id) : null);
  }

  create(input: NewUser) {
    if ([...this.store.users.values()].some((u) => u.email === input.email.value)) {
      return Promise.reject(new EmailAlreadyUsedError());
    }
    const now = new Date();
    const id = randomUUID();
    this.store.users.set(id, {
      id,
      email: input.email.value,
      passwordHash: input.passwordHash,
      emailVerified: input.emailVerified,
      passwordChangedAt: input.passwordHash ? now : null,
      createdAt: now,
    });
    this.store.profiles.set(id, {
      userId: id,
      displayName: input.displayName,
      cefrLevel: null,
      goals: [],
      preferredVoice: DEFAULT_VOICE_ID,
      speechRate: 'normal',
      saveRecordings: true,
      correctionMode: 'balanced',
      nativeLanguage: 'vi',
      avatarUrl: input.avatarUrl ?? null,
      onboardingCompleted: false,
      updatedAt: now,
    });
    return Promise.resolve(this.store.full(id) as UserWithProfile);
  }

  setPasswordHash(id: string, passwordHash: string | null, at: Date) {
    return Promise.resolve(this.patch(id, { passwordHash, passwordChangedAt: at }));
  }

  markEmailVerified(id: string) {
    return Promise.resolve(this.patch(id, { emailVerified: true }));
  }

  private patch(id: string, changes: Partial<UserRecord>): UserRecord {
    const user = this.store.users.get(id);
    if (!user) throw new Error(`no user ${id}`);
    const next = { ...user, ...changes };
    this.store.users.set(id, next);
    return next;
  }
}

export class InMemoryProfileRepository extends ProfileRepository {
  constructor(private readonly store: InMemoryStore) {
    super();
  }

  findByUserId(userId: string) {
    return Promise.resolve(this.store.profiles.get(userId) ?? null);
  }

  update(userId: string, changes: ProfileChanges) {
    const profile = this.store.profiles.get(userId);
    if (!profile) return Promise.reject(new Error(`no profile ${userId}`));
    const next = { ...profile, ...changes, updatedAt: new Date() };
    this.store.profiles.set(userId, next);
    return Promise.resolve(next);
  }
}

export class InMemoryRefreshTokenRepository extends RefreshTokenRepository {
  constructor(private readonly store: InMemoryStore) {
    super();
  }

  create(token: NewRefreshToken) {
    return Promise.resolve(this.insert(token));
  }

  private insert(token: NewRefreshToken): RefreshTokenRecord {
    const record: RefreshTokenRecord = {
      ...token,
      id: randomUUID(),
      revokedAt: null,
      replacedById: null,
      createdAt: new Date(),
    };
    this.store.tokens.set(record.id, record);
    return record;
  }

  findByHash(tokenHash: string) {
    const found = [...this.store.tokens.values()].find((t) => t.tokenHash === tokenHash);
    return Promise.resolve(found ?? null);
  }

  /** Check-and-replace without an await in between: atomic, like the conditional UPDATE. */
  rotate(currentId: string, next: NewRefreshToken) {
    const current = this.store.tokens.get(currentId);
    if (!current || current.replacedById || current.revokedAt) return Promise.resolve(null);
    const created = this.insert(next);
    this.store.tokens.set(currentId, { ...current, replacedById: created.id });
    return Promise.resolve(created);
  }

  revoke(id: string, at: Date) {
    const token = this.store.tokens.get(id);
    if (token && !token.revokedAt) this.store.tokens.set(id, { ...token, revokedAt: at });
    return Promise.resolve();
  }

  revokeAllForUser(userId: string, at: Date) {
    let count = 0;
    for (const token of this.store.tokens.values()) {
      if (token.userId === userId && !token.revokedAt) {
        this.store.tokens.set(token.id, { ...token, revokedAt: at });
        count += 1;
      }
    }
    return Promise.resolve(count);
  }
}

export class InMemoryIdentityRepository extends IdentityRepository {
  private readonly users: InMemoryUserRepository;

  constructor(private readonly store: InMemoryStore) {
    super();
    this.users = new InMemoryUserRepository(store);
  }

  findBySubject(provider: AuthProvider, providerSubject: string) {
    const found = [...this.store.identities.values()].find(
      (i) => i.provider === provider && i.providerSubject === providerSubject,
    );
    return Promise.resolve(found ?? null);
  }

  findByUser(userId: string) {
    return Promise.resolve([...this.store.identities.values()].filter((i) => i.userId === userId));
  }

  link(identity: NewIdentity) {
    try {
      return Promise.resolve(this.insert(identity));
    } catch (error) {
      return Promise.reject(error as Error);
    }
  }

  /** Both unique indexes of auth_identities, checked without an await in between. */
  private insert(identity: NewIdentity): IdentityRecord {
    const taken = [...this.store.identities.values()].some(
      (i) =>
        i.provider === identity.provider &&
        (i.providerSubject === identity.providerSubject || i.userId === identity.userId),
    );
    if (taken) throw new IdentityAlreadyLinkedError();
    const record: IdentityRecord = { ...identity, id: randomUUID(), linkedAt: new Date() };
    this.store.identities.set(record.id, record);
    return record;
  }

  async createWithIdentity(user: NewUser, identity: ExternalAccount) {
    const subjectTaken = [...this.store.identities.values()].some(
      (i) => i.provider === identity.provider && i.providerSubject === identity.providerSubject,
    );
    if (subjectTaken) throw new EmailAlreadyUsedError();
    const created = await this.users.create(user);
    this.insert({ ...identity, userId: created.id });
    return this.store.full(created.id) as UserWithProfile;
  }

  linkToAccount({ userId, identity, fill, at }: AccountLink) {
    try {
      this.insert({ ...identity, userId });
    } catch (error) {
      return Promise.reject(error as Error);
    }
    for (const token of [...this.store.tokens.values()]) {
      if (token.userId === userId) this.store.tokens.delete(token.id);
    }
    const profile = this.store.profiles.get(userId);
    if (profile) this.store.profiles.set(userId, { ...profile, ...fill });
    const user = this.store.users.get(userId);
    if (user) {
      this.store.users.set(userId, {
        ...user,
        emailVerified: true,
        passwordHash: null,
        passwordChangedAt: at,
      });
    }
    return Promise.resolve(this.store.full(userId) as UserWithProfile);
  }
}

/** The progress tables with the database's rules: an id counts once, newest group score wins. */
export class InMemoryProgressRepository extends ProgressRepository {
  constructor(private readonly store: InMemoryStore) {
    super();
  }

  recordAttempt(attempt: AttemptToRecord): Promise<RecordOutcome> {
    const { eventId, userId, category, day, scores, occurredAt } = attempt;
    if (this.store.processedEvents.has(eventId)) return Promise.resolve('duplicate');
    if (!this.store.users.has(userId)) return Promise.resolve('skipped');
    this.store.processedEvents.add(eventId);
    const key = `${userId}|${day}`;
    const current = this.store.progressDays.get(key) ?? { attempts: 0, average: 0 };
    this.store.progressDays.set(key, {
      attempts: current.attempts + 1,
      average: (current.average * current.attempts + scores.overall) / (current.attempts + 1),
    });
    const groupKey = `${userId}|${category}`;
    const latest = this.store.groupScores.get(groupKey);
    if (!latest || latest.scoredAt < occurredAt) {
      this.store.groupScores.set(groupKey, { ...scores, category, scoredAt: occurredAt });
    }
    return Promise.resolve('recorded');
  }

  readProgress(userId: string, today: string) {
    const day = this.store.progressDays.get(`${userId}|${today}`);
    const groups = [...this.store.groupScores.entries()]
      .filter(([key]) => key.startsWith(`${userId}|`))
      .map(([, group]) => ({
        category: group.category,
        overall: group.overall,
        accuracy: group.accuracy,
        fluency: group.fluency,
        prosody: group.prosody,
        scoredAt: group.scoredAt.toISOString(),
      }));
    return Promise.resolve({
      today: { day: today, attempts: day?.attempts ?? 0, average: day?.average ?? null },
      groups,
    });
  }
}

/** Overrides for `Test.createTestingModule(...).overrideProvider(...)`. */
export function inMemoryRepositories(store = new InMemoryStore()) {
  return {
    store,
    providers: [
      [UserRepository, new InMemoryUserRepository(store)],
      [ProfileRepository, new InMemoryProfileRepository(store)],
      [RefreshTokenRepository, new InMemoryRefreshTokenRepository(store)],
      [IdentityRepository, new InMemoryIdentityRepository(store)],
      [ProgressRepository, new InMemoryProgressRepository(store)],
    ] as const,
  };
}
