import { Global, Module } from '@nestjs/common';

import { PrismaTopicGenerationRepository } from '../topics/prisma-topic-generation.repository';
import { PrismaTopicRepository } from '../topics/prisma-topic.repository';
import { TopicGenerationRepository } from '../topics/topic-generation.repository';
import { TopicRepository } from '../topics/topic.repository';
import { PrismaWordUseRepository } from '../vocabulary/prisma-word-use.repository';
import { WordUseRepository } from '../vocabulary/word-use.repository';

import { MessageVideoRepository, PrismaMessageVideoRepository } from './message-video.repository';
import { MessageRepository, PrismaMessageRepository } from './message.repository';
import { MistakeRepository, PrismaMistakeRepository } from './mistake.repository';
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
    // Feature 005.
    { provide: TopicRepository, useClass: PrismaTopicRepository },
    { provide: TopicGenerationRepository, useClass: PrismaTopicGenerationRepository },
    { provide: WordUseRepository, useClass: PrismaWordUseRepository },
    // Feature 012.
    { provide: MistakeRepository, useClass: PrismaMistakeRepository },
    // Feature 006.
    { provide: MessageVideoRepository, useClass: PrismaMessageVideoRepository },
  ],
  exports: [
    SessionRepository,
    MessageRepository,
    OutboxRepository,
    TopicRepository,
    TopicGenerationRepository,
    WordUseRepository,
    MistakeRepository,
    MessageVideoRepository,
  ],
})
export class PersistenceModule {}
