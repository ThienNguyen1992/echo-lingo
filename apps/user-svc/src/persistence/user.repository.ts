import { Injectable } from '@nestjs/common';

import type { Email } from '../domain/email';

import { PrismaService } from './prisma.service';
import type { UserRecord, UserWithProfile } from './records';

/** Another account already uses this email (unique index `users_email_key`). */
export class EmailAlreadyUsedError extends Error {
  constructor() {
    super('Email already used');
    this.name = 'EmailAlreadyUsedError';
  }
}

export interface NewUser {
  email: Email;
  passwordHash: string | null;
  emailVerified: boolean;
  displayName: string;
  avatarUrl?: string | null;
}

/**
 * Repository pattern: how services load and store accounts, without knowing the database.
 * The abstract class doubles as the Nest DI token; tests can bind an in-memory fake.
 */
export abstract class UserRepository {
  abstract findById(id: string): Promise<UserWithProfile | null>;
  abstract findByEmail(email: Email): Promise<UserWithProfile | null>;
  /**
   * Creates the user and its profile together (a user never exists without a profile).
   * Throws EmailAlreadyUsedError when the email is taken, also when two sign-ups race.
   */
  abstract create(user: NewUser): Promise<UserWithProfile>;
  /** `null` disables password sign-in (safe-merge link, research R5). */
  abstract setPasswordHash(id: string, passwordHash: string | null, at: Date): Promise<UserRecord>;
  abstract markEmailVerified(id: string): Promise<UserRecord>;
  /**
   * Deletes the user with everything that cascades from it (feature 015) and stores `event` in the
   * outbox in the same transaction: both happen or neither does. Throws when the user does not
   * exist or when the event cannot be stored (the deletion is then rolled back).
   */
  abstract deleteWithEvent(id: string, event: OutboxEventToStore): Promise<void>;
}

/** What `deleteWithEvent` writes to the outbox (feature 015 data-model.md `outbox_events`). */
export interface OutboxEventToStore {
  eventId: string;
  type: string;
  envelope: unknown;
}

const withProfile = { profile: true, identities: true } as const;

/** Adapter pattern: maps UserRepository onto the Prisma client of user_db. */
@Injectable()
export class PrismaUserRepository extends UserRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  findById(id: string): Promise<UserWithProfile | null> {
    return this.prisma.user.findUnique({
      where: { id },
      include: withProfile,
    }) as Promise<UserWithProfile | null>;
  }

  findByEmail(email: Email): Promise<UserWithProfile | null> {
    return this.prisma.user.findUnique({
      where: { email: email.value },
      include: withProfile,
    }) as Promise<UserWithProfile | null>;
  }

  async create(user: NewUser): Promise<UserWithProfile> {
    try {
      return await this.insert(user);
    } catch (error) {
      if (isUniqueViolation(error)) throw new EmailAlreadyUsedError();
      throw error;
    }
  }

  private insert(user: NewUser): Promise<UserWithProfile> {
    return this.prisma.user.create({
      data: {
        email: user.email.value,
        passwordHash: user.passwordHash,
        emailVerified: user.emailVerified,
        passwordChangedAt: user.passwordHash ? new Date() : null,
        profile: {
          create: { displayName: user.displayName, avatarUrl: user.avatarUrl ?? null },
        },
      },
      include: withProfile,
    }) as Promise<UserWithProfile>;
  }

  setPasswordHash(id: string, passwordHash: string | null, at: Date): Promise<UserRecord> {
    return this.prisma.user.update({
      where: { id },
      data: { passwordHash, passwordChangedAt: at },
    });
  }

  markEmailVerified(id: string): Promise<UserRecord> {
    return this.prisma.user.update({ where: { id }, data: { emailVerified: true } });
  }

  // Transactional Outbox pattern (https://microservices.io/patterns/data/transactional-outbox.html):
  // the delete and the `user.deleted` row are one transaction; the relay publishes it afterwards.
  async deleteWithEvent(id: string, event: OutboxEventToStore): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.outboxEvent.create({
        data: { eventId: event.eventId, type: event.type, envelope: event.envelope as object },
      }),
      this.prisma.user.delete({ where: { id } }),
    ]);
  }
}

/** Prisma P2002 = unique constraint failed (the only unique column of `users` is `email`). */
function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === 'P2002';
}
