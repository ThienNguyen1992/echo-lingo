import { Injectable } from '@nestjs/common';

import { PrismaService } from './prisma.service';

/** How many rows `deleteAllOf` removed per owner table (counts only, never content). */
export interface ErasedRows {
  sessions: number;
  topics: number;
  topicGenerations: number;
  events: number;
}

/**
 * Repository pattern for "delete everything of one learner" (feature 015 US2). conversation-svc
 * keeps no foreign key to the user service's learners, so this is the one place that knows which
 * tables carry a learner: sessions (their messages, reports, mistakes, word uses, videos and
 * photos go with them by cascade), the learner's own topics, the daily generation counts, and the
 * outbox events, whose envelope can quote what the learner said (`session.review_items_ready`).
 * Library topics (no owner) and other learners are never touched.
 */
export abstract class LearnerDataRepository {
  /** One transaction. Idempotent: a learner with no data removes nothing and does not fail. */
  abstract deleteAllOf(userId: string): Promise<ErasedRows>;
}

/** Adapter pattern: LearnerDataRepository on the Prisma client of conversation_db. */
@Injectable()
export class PrismaLearnerDataRepository extends LearnerDataRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async deleteAllOf(userId: string): Promise<ErasedRows> {
    const [sessions, topics, topicGenerations, events] = await this.prisma.$transaction([
      this.prisma.session.deleteMany({ where: { userId } }),
      this.prisma.topic.deleteMany({ where: { ownerId: userId } }),
      this.prisma.topicGeneration.deleteMany({ where: { userId } }),
      this.prisma.outboxEvent.deleteMany({
        where: { envelope: { path: ['payload', 'userId'], equals: userId } },
      }),
    ]);
    return {
      sessions: sessions.count,
      topics: topics.count,
      topicGenerations: topicGenerations.count,
      events: events.count,
    };
  }
}
