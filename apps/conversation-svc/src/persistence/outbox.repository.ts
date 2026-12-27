import { OutboxRepository } from '@echo-lingo/nest-common/messaging';
import type { OutboxRecord } from '@echo-lingo/nest-common/messaging';
import { Injectable } from '@nestjs/common';

import type { Prisma } from '../generated/prisma/client';

import { PrismaService } from './prisma.service';
import type { NewOutboxEvent } from './session.repository';

/** Repository port for an event that comes with no other change (the review card of a chat). */
export abstract class EventOutbox {
  abstract add(event: NewOutboxEvent): Promise<void>;
}

/** Adapter pattern: EventOutbox on the Prisma client. */
@Injectable()
export class PrismaEventOutbox extends EventOutbox {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async add({ eventId, type, envelope }: NewOutboxEvent): Promise<void> {
    await this.prisma.outboxEvent.create({
      data: { eventId, type, envelope: envelope as Prisma.InputJsonValue },
    });
  }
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
