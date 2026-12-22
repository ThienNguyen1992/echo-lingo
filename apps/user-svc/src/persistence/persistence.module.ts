import { OutboxRepository } from '@echo-lingo/nest-common/messaging';
import { Global, Module } from '@nestjs/common';

import { PrismaReviewCardRepository, ReviewCardRepository } from '../review/review-card.repository';

import { IdentityRepository, PrismaIdentityRepository } from './identity.repository';
import { PrismaOutboxRepository } from './outbox.repository';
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
    { provide: ReviewCardRepository, useClass: PrismaReviewCardRepository },
    { provide: OutboxRepository, useClass: PrismaOutboxRepository },
  ],
  exports: [
    UserRepository,
    ProfileRepository,
    RefreshTokenRepository,
    IdentityRepository,
    ProgressRepository,
    ReviewCardRepository,
    OutboxRepository,
  ],
})
export class PersistenceModule {}
