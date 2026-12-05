import type { AuthProvider } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import { PrismaService } from './prisma.service';
import type { IdentityRecord } from './records';

export interface NewIdentity {
  userId: string;
  provider: AuthProvider;
  providerSubject: string;
  emailAtLink: string;
}

/** Repository pattern for data-model.md AuthIdentity (Google `sub` linked to an account). */
export abstract class IdentityRepository {
  abstract findBySubject(
    provider: AuthProvider,
    providerSubject: string,
  ): Promise<IdentityRecord | null>;
  abstract findByUser(userId: string): Promise<IdentityRecord[]>;
  abstract link(identity: NewIdentity): Promise<IdentityRecord>;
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
}
