import type { AuthProvider } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import { PrismaService } from './prisma.service';
import type { IdentityRecord, UserWithProfile } from './records';
import type { NewUser } from './user.repository';
import { EmailAlreadyUsedError } from './user.repository';

export interface NewIdentity {
  userId: string;
  provider: AuthProvider;
  providerSubject: string;
  emailAtLink: string;
}

/** The account already has an identity of this provider, or the subject belongs to another. */
export class IdentityAlreadyLinkedError extends Error {
  constructor() {
    super('Identity already linked');
    this.name = 'IdentityAlreadyLinkedError';
  }
}

export type ExternalAccount = Omit<NewIdentity, 'userId'>;

/** research R5 step 2: what a first link changes on an existing account, all at once. */
export interface AccountLink {
  userId: string;
  identity: ExternalAccount;
  /** Profile fields that are still empty and get the provider's value. */
  fill: { displayName?: string; avatarUrl?: string };
  at: Date;
}

const withProfile = { profile: true, identities: true } as const;

/** Repository pattern for data-model.md AuthIdentity (Google `sub` linked to an account). */
export abstract class IdentityRepository {
  abstract findBySubject(
    provider: AuthProvider,
    providerSubject: string,
  ): Promise<IdentityRecord | null>;
  abstract findByUser(userId: string): Promise<IdentityRecord[]>;
  abstract link(identity: NewIdentity): Promise<IdentityRecord>;
  /**
   * research R5 step 3: user + profile + identity together. Throws EmailAlreadyUsedError when the
   * email or the identity was taken meanwhile (a concurrent sign-up or first sign-in).
   */
  abstract createWithIdentity(user: NewUser, identity: ExternalAccount): Promise<UserWithProfile>;
  /**
   * research R5 step 2 in one transaction: insert the identity, mark the email verified, disable
   * the password, end every session, fill the empty profile fields. Throws
   * IdentityAlreadyLinkedError when a concurrent first sign-in linked first.
   *
   * Sessions end by deleting their refresh tokens, not by marking them revoked: the old browser
   * refreshes on its own, and a revoked token there would count as reuse (research R3) and sign
   * out the session this very sign-in is about to start. An unknown token is just SESSION_EXPIRED.
   */
  abstract linkToAccount(link: AccountLink): Promise<UserWithProfile>;
}

/** Adapter pattern: IdentityRepository on the Prisma client. */
@Injectable()
export class PrismaIdentityRepository extends IdentityRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  findBySubject(provider: AuthProvider, providerSubject: string): Promise<IdentityRecord | null> {
    return this.prisma.authIdentity.findUnique({
      where: { provider_providerSubject: { provider, providerSubject } },
    });
  }

  findByUser(userId: string): Promise<IdentityRecord[]> {
    return this.prisma.authIdentity.findMany({ where: { userId }, orderBy: { linkedAt: 'asc' } });
  }

  link(identity: NewIdentity): Promise<IdentityRecord> {
    return this.prisma.authIdentity.create({ data: identity });
  }

  async createWithIdentity(user: NewUser, identity: ExternalAccount): Promise<UserWithProfile> {
    try {
      return (await this.prisma.user.create({
        data: {
          email: user.email.value,
          passwordHash: user.passwordHash,
          emailVerified: user.emailVerified,
          passwordChangedAt: user.passwordHash ? new Date() : null,
          profile: {
            create: { displayName: user.displayName, avatarUrl: user.avatarUrl ?? null },
          },
          identities: { create: identity },
        },
        include: withProfile,
      })) as UserWithProfile;
    } catch (error) {
      if (isUniqueViolation(error)) throw new EmailAlreadyUsedError();
      throw error;
    }
  }

  async linkToAccount({ userId, identity, fill, at }: AccountLink): Promise<UserWithProfile> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.authIdentity.create({ data: { ...identity, userId } });
        await tx.refreshToken.deleteMany({ where: { userId } });
        if (fill.displayName !== undefined || fill.avatarUrl !== undefined) {
          await tx.profile.update({ where: { userId }, data: fill });
        }
        return (await tx.user.update({
          where: { id: userId },
          data: { emailVerified: true, passwordHash: null, passwordChangedAt: at },
          include: withProfile,
        })) as UserWithProfile;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new IdentityAlreadyLinkedError();
      throw error;
    }
  }
}

/** Prisma P2002 = unique constraint failed. */
function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === 'P2002';
}
