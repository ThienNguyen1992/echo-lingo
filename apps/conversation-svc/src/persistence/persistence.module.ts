import { Global, Module } from '@nestjs/common';

import { MessageRepository, PrismaMessageRepository } from './message.repository';
import { OutboxRepository, PrismaOutboxRepository } from './outbox.repository';
import { PrismaService } from './prisma.service';
import { PrismaSessionRepository, SessionRepository } from './session.repository';

/** Binds each repository port to its Prisma adapter; feature modules inject the abstract class. */
@Global()
@Module({
  providers: [
    PrismaService,
    { provide: SessionRepository, useClass: PrismaSessionRepository },
    { provide: MessageRepository, useClass: PrismaMessageRepository },
    { provide: OutboxRepository, useClass: PrismaOutboxRepository },
  ],
  exports: [SessionRepository, MessageRepository, OutboxRepository],
})
export class PersistenceModule {}
