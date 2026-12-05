import type { CefrLevel, ConversationMode } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import { PrismaService } from './prisma.service';
import type { SessionRecord } from './records';

export interface NewSession {
  userId: string;
  mode: ConversationMode;
  cefrLevel: CefrLevel;
  promptVersion: string;
}

export interface SessionPageRequest {
  skip: number;
  take: number;
}

/**
 * Repository pattern for data-model.md Session. Every read takes the owner's id: a session of
 * another learner is simply not found (FR-024).
 */
export abstract class SessionRepository {
  abstract create(session: NewSession): Promise<SessionRecord>;
  abstract findOwned(id: string, userId: string): Promise<SessionRecord | null>;
  /** Newest first by `startedAt`, with the owner's total count. */
  abstract listOwned(
    userId: string,
    page: SessionPageRequest,
  ): Promise<{ items: SessionRecord[]; total: number }>;
  /** Adds one answered turn; returns the new `turnCount`. */
  abstract incrementTurnCount(id: string): Promise<number>;
}

/** Adapter pattern: SessionRepository on the Prisma client. */
@Injectable()
export class PrismaSessionRepository extends SessionRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  create(session: NewSession): Promise<SessionRecord> {
    return this.prisma.session.create({ data: session });
  }

  findOwned(id: string, userId: string): Promise<SessionRecord | null> {
    return this.prisma.session.findFirst({ where: { id, userId } });
  }

  async listOwned(userId: string, { skip, take }: SessionPageRequest) {
    const [items, total] = await this.prisma.$transaction([
      this.prisma.session.findMany({
        where: { userId },
        orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
        skip,
        take,
      }),
      this.prisma.session.count({ where: { userId } }),
    ]);
    return { items, total };
  }

  async incrementTurnCount(id: string): Promise<number> {
    const { turnCount } = await this.prisma.session.update({
      where: { id },
      data: { turnCount: { increment: 1 } },
      select: { turnCount: true },
    });
    return turnCount;
  }
}
