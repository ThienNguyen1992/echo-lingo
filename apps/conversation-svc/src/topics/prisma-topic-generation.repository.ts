import { Injectable } from '@nestjs/common';

import { PrismaService } from '../persistence/prisma.service';

import { TopicGenerationRepository } from './topic-generation.repository';
import type { AttemptOutcome } from './topic-generation.repository';

/** Adapter pattern: TopicGenerationRepository on the Prisma client. */
@Injectable()
export class PrismaTopicGenerationRepository extends TopicGenerationRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async recordAttempt(userId: string, at: Date): Promise<void> {
    await this.prisma.topicGeneration.create({ data: { userId, createdAt: at } });
  }

  async recentAttempts(userId: string, since: Date): Promise<Date[]> {
    const rows = await this.prisma.topicGeneration.findMany({
      where: { userId, createdAt: { gt: since } },
      orderBy: { createdAt: 'asc' },
      select: { createdAt: true },
    });
    return rows.map((row) => row.createdAt);
  }

  /** A per-learner transaction-scoped advisory lock serialises the count and the insert. */
  async tryRecordAttempt(
    userId: string,
    at: Date,
    since: Date,
    limit: number,
  ): Promise<AttemptOutcome> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${userId}))`;
      const rows = await tx.topicGeneration.findMany({
        where: { userId, createdAt: { gt: since } },
        orderBy: { createdAt: 'asc' },
        select: { createdAt: true },
      });
      if (rows.length >= limit) return { recorded: false, oldest: rows[0]?.createdAt ?? at };
      await tx.topicGeneration.create({ data: { userId, createdAt: at } });
      return { recorded: true };
    });
  }
}
