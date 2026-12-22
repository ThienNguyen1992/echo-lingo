import { OutboxRepository } from '@echo-lingo/nest-common/messaging';
import type { OutboxRecord } from '@echo-lingo/nest-common/messaging';
import { Injectable } from '@nestjs/common';

import { PrismaService } from './prisma.service';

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
