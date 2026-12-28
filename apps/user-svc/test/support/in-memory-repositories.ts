import { randomUUID } from 'node:crypto';

import { DEFAULT_VOICE_ID } from '@echo-lingo/contracts';
import type { AuthProvider } from '@echo-lingo/contracts';
import { OutboxRepository } from '@echo-lingo/nest-common/messaging';
import type { OutboxRecord } from '@echo-lingo/nest-common/messaging';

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
import type {
  AttemptToRecord,
  DailyPracticeSummary,
  RecordOutcome,
  ReportToRecord,
  SessionToRecord,
} from '../../src/persistence/progress.repository';
import {
  DEFAULT_WPM_WEIGHT_SEC,
  outcomesBySound,
  SOUND_HISTORY_LENGTH,
  ProgressRepository,
} from '../../src/persistence/progress.repository';
import type {
  IdentityRecord,
  ProfileRecord,
  RefreshTokenRecord,
  UserRecord,
  UserWithProfile,
} from '../../src/persistence/records';
import type { NewRefreshToken } from '../../src/persistence/refresh-token.repository';
import { RefreshTokenRepository } from '../../src/persistence/refresh-token.repository';
import type { NewUser, OutboxEventToStore } from '../../src/persistence/user.repository';
import { EmailAlreadyUsedError, UserRepository } from '../../src/persistence/user.repository';
import { buildLearnerProgress } from '../../src/progress/overview-builder';
import type { LearnerProgress } from '../../src/progress/progress.dto';
import { shiftDay } from '../../src/progress/vietnam-day';
import type { ReviewCardRecord, ReviewLogRecord } from '../../src/review/review-card.repository';
import { ReviewCardRepository } from '../../src/review/review-card.repository';

import { InMemoryReviewCardRepository } from './in-memory-review-card.repository';

/**
 * In-memory adapters of the repository ports, with the same rules as the database (unique email,
 * unique token hash). Lets the HTTP tests run without PostgreSQL; the Prisma adapters are tested
 * against a real database in persistence.int-spec.ts.
 */
function dropWhere<V>(map: Map<string, V>, matches: (value: V, key: string) => boolean): void {
  for (const [key, value] of [...map]) if (matches(value, key)) map.delete(key);
}

export class InMemoryStore {
  users = new Map<string, UserRecord>();
  profiles = new Map<string, ProfileRecord>();
  tokens = new Map<string, RefreshTokenRecord>();
  identities = new Map<string, IdentityRecord>();
  processedEvents = new Set<string>();
  progressDays = new Map<
    string,
    {
      attempts: number;
      average: number;
      minutes: number;
      sessions: number;
      wpmAvg: number | null;
      wpmWeight: number;
    }
  >();
  sessionWeights = new Map<
    string,
    { userId: string; day: string; durationSec: number; turnCount: number }
  >();
  groupScores = new Map<string, AttemptToRecord['scores'] & { category: string; scoredAt: Date }>();
  soundStats = new Map<string, string[]>();
  reviewCards: ReviewCardRecord[] = [];
  reviewLogs: ReviewLogRecord[] = [];
  /** Feature 015: events stored by `deleteWithEvent`, as the outbox table would. */
  outbox: OutboxRecord[] = [];
  /** Set to make the next `deleteWithEvent` fail before anything changes (atomicity tests). */
  failOutboxWrite = false;

  /** The same cascade as `ON DELETE CASCADE` from `users` in user_db (feature 015). */
  cascadeDelete(id: string): void {
    this.users.delete(id);
    this.profiles.delete(id);
    dropWhere(this.tokens, (token) => token.userId === id);
    dropWhere(this.identities, (identity) => identity.userId === id);
    dropWhere(this.sessionWeights, (weight) => weight.userId === id);
    dropWhere(this.progressDays, (_row, key) => key.startsWith(`${id}|`));
    dropWhere(this.groupScores, (_row, key) => key.startsWith(`${id}|`));
    dropWhere(this.soundStats, (_row, key) => key.startsWith(`${id}|`));
    this.reviewCards = this.reviewCards.filter((card) => card.userId !== id);
    this.reviewLogs = this.reviewLogs.filter((log) => log.userId !== id);
  }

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
      memoryEnabled: null,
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

  deleteWithEvent(id: string, event: OutboxEventToStore) {
    const { store } = this;
    if (!store.users.has(id)) return Promise.reject(new Error(`no user ${id}`));
    if (store.failOutboxWrite) return Promise.reject(new Error('outbox write failed'));
    store.outbox.push({ ...event, createdAt: new Date(), publishedAt: null });
    store.cascadeDelete(id);
    return Promise.resolve();
  }

  private patch(id: string, changes: Partial<UserRecord>): UserRecord {
    const user = this.store.users.get(id);
    if (!user) throw new Error(`no user ${id}`);
    const next = { ...user, ...changes };
    this.store.users.set(id, next);
    return next;
  }
}

export class InMemoryOutboxRepository extends OutboxRepository {
  constructor(private readonly store: InMemoryStore) {
    super();
  }

  pending(limit: number) {
    return Promise.resolve(
      this.store.outbox.filter((row) => row.publishedAt === null).slice(0, limit),
    );
  }

  markPublished(eventId: string, at: Date) {
    const row = this.store.outbox.find((r) => r.eventId === eventId);
    if (row && row.publishedAt === null) row.publishedAt = at;
    return Promise.resolve();
  }
}

export class InMemoryProfileRepository extends ProfileRepository {
  constructor(private readonly store: InMemoryStore) {
    super();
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
    const current = this.store.progressDays.get(key) ?? {
      attempts: 0,
      average: 0,
      minutes: 0,
      sessions: 0,
      wpmAvg: null,
      wpmWeight: 0,
    };
    this.store.progressDays.set(key, {
      ...current,
      attempts: current.attempts + 1,
      average: (current.average * current.attempts + scores.overall) / (current.attempts + 1),
    });
    const groupKey = `${userId}|${category}`;
    const latest = this.store.groupScores.get(groupKey);
    if (!latest || latest.scoredAt < occurredAt) {
      this.store.groupScores.set(groupKey, { ...scores, category, scoredAt: occurredAt });
    }
    for (const [phone, outcomes] of outcomesBySound(attempt.sounds)) {
      const soundKey = `${userId}|${phone}`;
      const recent = [...(this.store.soundStats.get(soundKey) ?? []), ...outcomes];
      this.store.soundStats.set(soundKey, recent.slice(-SOUND_HISTORY_LENGTH));
    }
    return Promise.resolve('recorded');
  }

  recordSession(session: SessionToRecord): Promise<RecordOutcome> {
    const { eventId, userId, sessionId, day, minutes, durationSec, turnCount } = session;
    if (this.store.processedEvents.has(eventId)) return Promise.resolve('duplicate');
    if (!this.store.users.has(userId)) return Promise.resolve('skipped');
    this.store.processedEvents.add(eventId);
    const key = `${userId}|${day}`;
    const current = this.store.progressDays.get(key) ?? {
      attempts: 0,
      average: 0,
      minutes: 0,
      sessions: 0,
      wpmAvg: null,
      wpmWeight: 0,
    };
    this.store.progressDays.set(key, {
      ...current,
      minutes: current.minutes + minutes,
      sessions: current.sessions + 1,
    });
    this.store.sessionWeights.set(sessionId, { userId, day, durationSec, turnCount });
    return Promise.resolve('recorded');
  }

  recordReport(report: ReportToRecord): Promise<RecordOutcome> {
    const { eventId, userId, sessionId, wpm, day } = report;
    if (this.store.processedEvents.has(eventId)) return Promise.resolve('duplicate');
    if (!this.store.users.has(userId)) return Promise.resolve('skipped');
    this.store.processedEvents.add(eventId);
    if (wpm <= 0) return Promise.resolve('recorded');
    const meta = this.store.sessionWeights.get(sessionId);
    const targetDay = meta?.day ?? day;
    const weight = meta && meta.durationSec > 0 ? meta.durationSec : DEFAULT_WPM_WEIGHT_SEC;
    const key = `${userId}|${targetDay}`;
    const current = this.store.progressDays.get(key) ?? {
      attempts: 0,
      average: 0,
      minutes: 0,
      sessions: 0,
      wpmAvg: null,
      wpmWeight: 0,
    };
    const nextWeight = current.wpmWeight + weight;
    const nextAvg = ((current.wpmAvg ?? 0) * current.wpmWeight + wpm * weight) / nextWeight;
    this.store.progressDays.set(key, { ...current, wpmAvg: nextAvg, wpmWeight: nextWeight });
    return Promise.resolve('recorded');
  }

  readSounds(userId: string) {
    const own = [...this.store.soundStats].filter(([key]) => key.startsWith(`${userId}|`));
    return Promise.resolve(
      own.map(([key, recent]) => ({ phone: key.slice(userId.length + 1), recent })),
    );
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

  readDailySummary(userId: string, day: string): Promise<DailyPracticeSummary> {
    const entry = this.store.progressDays.get(`${userId}|${day}`);
    return Promise.resolve({
      day,
      minutes: entry?.minutes ?? 0,
      sessions: entry?.sessions ?? 0,
    });
  }

  readProgressOverview(userId: string, today: string, days: 7 | 30): Promise<LearnerProgress> {
    const startDay = shiftDay(today, -(days - 1));
    const prefix = `${userId}|`;
    const rows = [];
    const practicedDays: string[] = [];
    for (const [key, entry] of this.store.progressDays.entries()) {
      if (!key.startsWith(prefix)) continue;
      const day = key.slice(prefix.length);
      if (day <= today && (entry.sessions > 0 || entry.attempts > 0)) practicedDays.push(day);
      if (day >= startDay && day <= today) {
        rows.push({
          day,
          minutes: entry.minutes,
          sessions: entry.sessions,
          wpmAvg: entry.wpmAvg,
          wpmWeight: entry.wpmWeight,
          pronAttempts: entry.attempts,
          pronAvg: entry.attempts > 0 ? entry.average : null,
        });
      }
    }
    return Promise.resolve(buildLearnerProgress({ days, today, rows, practicedDays }));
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
      [ReviewCardRepository, new InMemoryReviewCardRepository(store)],
      [OutboxRepository, new InMemoryOutboxRepository(store)],
    ] as const,
  };
}
