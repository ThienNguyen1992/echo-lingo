import { Global, Module } from '@nestjs/common';

import { IdentityRepository, PrismaIdentityRepository } from './identity.repository';
import { PrismaService } from './prisma.service';
import { PrismaProfileRepository, ProfileRepository } from './profile.repository';
import { PrismaProgressRepository, ProgressRepository } from './progress.repository';
import { PrismaRefreshTokenRepository, RefreshTokenRepository } from './refresh-token.repository';
import { PrismaUserRepository, UserRepository } from './user.repository';

/** Binds each repository port to its Prisma adapter; feature modules inject the abstract class. */
@Global()
@Module({
  providers: [
    PrismaService,
    { provide: UserRepository, useClass: PrismaUserRepository },
    { provide: ProfileRepository, useClass: PrismaProfileRepository },
    { provide: RefreshTokenRepository, useClass: PrismaRefreshTokenRepository },
    { provide: IdentityRepository, useClass: PrismaIdentityRepository },
    { provide: ProgressRepository, useClass: PrismaProgressRepository },
  ],
  exports: [
    UserRepository,
    ProfileRepository,
    RefreshTokenRepository,
    IdentityRepository,
    ProgressRepository,
  ],
})
export class PersistenceModule {}
