import { Injectable } from '@nestjs/common';

import { PrismaService } from './prisma.service';
import type { OutboxRecord } from './records';

/**
 * Repository pattern for data-model.md OutboxEvent (research R10). Rows are written in the same
 * transaction as the change they describe (session end); the relay publishes and marks them.
 */
export abstract class OutboxRepository {
  /** Unpublished events, oldest first. */
  abstract pending(limit: number): Promise<OutboxRecord[]>;
  abstract markPublished(eventId: string, at: Date): Promise<void>;
}

/** Adapter pattern: OutboxRepository on the Prisma client. */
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
