import { Injectable } from '@nestjs/common';

import { PrismaService } from '../persistence/prisma.service';

import { TopicGenerationRepository } from './topic-generation.repository';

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
}
