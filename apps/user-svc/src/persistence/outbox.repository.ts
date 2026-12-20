import { Injectable } from '@nestjs/common';

import { PrismaService } from './prisma.service';
import type { OutboxRecord } from './records';

/**
 * Repository pattern for data-model.md OutboxEvent (feature 015, research R2). The row is written
 * in the same transaction as the deletion it describes (`UserRepository.deleteWithEvent`); the
 * relay publishes it and marks it.
 */
export abstract class OutboxRepository {
  /** Unpublished events, oldest first. */
  abstract pending(limit: number): Promise<OutboxRecord[]>;
  abstract markPublished(eventId: string, at: Date): Promise<void>;
}

/** Adapter pattern: OutboxRepository on the Prisma client of user_db. */
@Injectable()
export class PrismaOutboxRepository extends OutboxRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  pending(limit: number): Promise<OutboxRecord[]> {
    return this.prisma.outboxEvent.findMany({
      where: { publishedAt: null },
      orderBy: { createdAt: 'asc' },
      take: limit,
    });
  }

  async markPublished(eventId: string, at: Date): Promise<void> {
    await this.prisma.outboxEvent.updateMany({
      where: { eventId, publishedAt: null },
      data: { publishedAt: at },
    });
  }
}
