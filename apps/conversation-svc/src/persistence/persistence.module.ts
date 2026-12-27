import { OutboxRepository } from '@echo-lingo/nest-common/messaging';
import { Global, Module } from '@nestjs/common';

import { MemoryRepository, PrismaMemoryRepository } from '../memory/memory.repository';
import { PrismaTopicGenerationRepository } from '../topics/prisma-topic-generation.repository';
import { PrismaTopicRepository } from '../topics/prisma-topic.repository';
import { TopicGenerationRepository } from '../topics/topic-generation.repository';
import { TopicRepository } from '../topics/topic.repository';
import { PrismaWordUseRepository } from '../vocabulary/prisma-word-use.repository';
import { WordUseRepository } from '../vocabulary/word-use.repository';
import {
  PrismaWeaknessHistoryRepository,
  WeaknessHistoryRepository,
} from '../weaknesses/weakness-history.repository';

import { LearnerDataRepository, PrismaLearnerDataRepository } from './learner-data.repository';
import { MessageImageRepository, PrismaMessageImageRepository } from './message-image.repository';
import { MessageVideoRepository, PrismaMessageVideoRepository } from './message-video.repository';
import { MessageRepository, PrismaMessageRepository } from './message.repository';
import { MistakeRepository, PrismaMistakeRepository } from './mistake.repository';
import { EventOutbox, PrismaEventOutbox, PrismaOutboxRepository } from './outbox.repository';
import { PrismaService } from './prisma.service';
import {
  PrismaSessionReportRepository,
  SessionReportRepository,
} from './session-report.repository';
import { PrismaSessionRepository, SessionRepository } from './session.repository';

/** Binds each repository port to its Prisma adapter; feature modules inject the abstract class. */
@Global()
@Module({
  providers: [
    PrismaService,
    { provide: SessionRepository, useClass: PrismaSessionRepository },
    { provide: MessageRepository, useClass: PrismaMessageRepository },
    { provide: OutboxRepository, useClass: PrismaOutboxRepository },
    { provide: EventOutbox, useClass: PrismaEventOutbox },
    // Feature 005.
    { provide: TopicRepository, useClass: PrismaTopicRepository },
    { provide: TopicGenerationRepository, useClass: PrismaTopicGenerationRepository },
    { provide: WordUseRepository, useClass: PrismaWordUseRepository },
    // Feature 012.
    { provide: MistakeRepository, useClass: PrismaMistakeRepository },
    // Feature 006.
    { provide: MessageVideoRepository, useClass: PrismaMessageVideoRepository },
    // Feature 007.
    { provide: MessageImageRepository, useClass: PrismaMessageImageRepository },
    // Feature 010.
    { provide: SessionReportRepository, useClass: PrismaSessionReportRepository },
    // Feature 015.
    { provide: LearnerDataRepository, useClass: PrismaLearnerDataRepository },
    // Feature 014.
    { provide: WeaknessHistoryRepository, useClass: PrismaWeaknessHistoryRepository },
    // Feature 016.
    { provide: MemoryRepository, useClass: PrismaMemoryRepository },
  ],
  exports: [
    SessionRepository,
    MessageRepository,
    OutboxRepository,
    EventOutbox,
    TopicRepository,
    TopicGenerationRepository,
    WordUseRepository,
    MistakeRepository,
    MessageVideoRepository,
    MessageImageRepository,
    SessionReportRepository,
    LearnerDataRepository,
    WeaknessHistoryRepository,
    MemoryRepository,
  ],
})
export class PersistenceModule {}
