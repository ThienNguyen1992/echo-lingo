import { Injectable } from '@nestjs/common';

import { PrismaService } from '../persistence/prisma.service';
import type { WordUseRecord } from '../persistence/records';

import { WordUseRepository } from './word-use.repository';
import type { NewWordUse } from './word-use.repository';

/** Adapter pattern: WordUseRepository on the Prisma client. */
@Injectable()
export class PrismaWordUseRepository extends WordUseRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async insertNew(sessionId: string, uses: NewWordUse[]): Promise<string[]> {
    if (uses.length === 0) return [];
    // `ON CONFLICT DO NOTHING` on (session_id, word): of two writers only one stores a word.
    const rows = await this.prisma.targetWordUse.createManyAndReturn({
      data: uses.map((use) => ({ sessionId, word: use.word, messageId: use.messageId })),
      skipDuplicates: true,
      select: { word: true },
    });
    const inserted = new Set(rows.map((row) => row.word));
    return uses.map((use) => use.word).filter((word) => inserted.has(word));
  }

  listBySession(sessionId: string): Promise<WordUseRecord[]> {
    return this.prisma.targetWordUse.findMany({
      where: { sessionId },
      orderBy: [{ usedAt: 'asc' }, { word: 'asc' }],
    });
  }

  async countBySessions(sessionIds: string[]): Promise<Map<string, number>> {
    if (sessionIds.length === 0) return new Map();
    const rows = await this.prisma.targetWordUse.groupBy({
      by: ['sessionId'],
      where: { sessionId: { in: sessionIds } },
      _count: { word: true },
    });
    return new Map(rows.map((row) => [row.sessionId, row._count.word]));
  }
}
