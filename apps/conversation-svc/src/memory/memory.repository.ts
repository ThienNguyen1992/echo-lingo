import { MAX_MEMORIES } from '@echo-lingo/contracts';
import type { MemoryKind } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../persistence/prisma.service';

/** data-model.md Memory, without its vector. */
export interface MemoryRecord {
  id: string;
  kind: MemoryKind;
  text: string;
  sessionId: string;
  lastSeenAt: Date;
  /** The learner's message it came from, read from the message. */
  source: string;
}

export type FoundMemory = Pick<MemoryRecord, 'id' | 'text' | 'lastSeenAt'>;

interface NewFact {
  kind: MemoryKind;
  text: string;
  /** null when speech-svc could not make it: the memory is listed, and searched once it has one. */
  embedding: number[] | null;
}

/** What one session says about the learner's memories (research R5). */
export type MemoryChange = {
  /** The learner's message that says it, in the saved session, and when it was said. */
  sourceMessageId: string;
  saidAt: Date;
} & (
  | ({ action: 'new' } & NewFact)
  | ({ action: 'replace'; existingId: string } & NewFact)
  | { action: 'repeat'; existingId: string }
);

/**
 * Repository pattern for data-model.md memories (feature 016). Every method a learner's request
 * reaches is limited to one owner, so nobody can reach another learner's memories (FR-016).
 */
export abstract class MemoryRepository {
  /** Every memory of the learner, the one said last first. */
  abstract list(userId: string): Promise<MemoryRecord[]>;
  /** False when the learner has no such memory. */
  abstract delete(userId: string, id: string): Promise<boolean>;
  /** The memories closest in meaning, closest first; the partner decides whether one fits. */
  abstract search(userId: string, vector: number[], limit: number): Promise<FoundMemory[]>;
  /** The memory not given to the partner for the longest time, one never given first (FR-009). */
  abstract longestUnused(userId: string): Promise<FoundMemory | null>;
  /** The partner was given these memories. */
  abstract markUsed(userId: string, ids: string[], now: Date): Promise<void>;
  /**
   * Saves what a session taught, once: false, and nothing changed, when it was done before or the
   * session is gone. Over the limit, the memories longest not said or used go (FR-005).
   */
  abstract saveForSession(
    userId: string,
    sessionId: string,
    changes: MemoryChange[],
    now: Date,
  ): Promise<boolean>;
  /** Whether `saveForSession` was done for this session. */
  abstract isDone(sessionId: string): Promise<boolean>;
  /** Memories of any learner that still need a vector (research R10). */
  abstract withoutVector(limit: number): Promise<{ id: string; text: string }[]>;
  abstract setVector(id: string, vector: number[]): Promise<void>;
}

const toSql = (vector: number[]): string => JSON.stringify(vector);

/**
 * Adapter pattern: MemoryRepository on Prisma; vectors need raw SQL (pgvector).
 * shortcut: exact search over one learner's rows, add an HNSW index above about 50,000 rows each.
 */
@Injectable()
export class PrismaMemoryRepository extends MemoryRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(userId: string): Promise<MemoryRecord[]> {
    const rows = await this.prisma.memory.findMany({
      where: { userId },
      orderBy: [{ lastSeenAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        kind: true,
        text: true,
        sessionId: true,
        lastSeenAt: true,
        sourceMessage: { select: { content: true } },
      },
    });
    return rows.map(({ sourceMessage, ...row }) => ({ ...row, source: sourceMessage.content }));
  }

  async delete(userId: string, id: string): Promise<boolean> {
    return (await this.prisma.memory.deleteMany({ where: { id, userId } })).count > 0;
  }

  search(userId: string, vector: number[], limit: number): Promise<FoundMemory[]> {
    return this.prisma.$queryRaw<FoundMemory[]>`
      SELECT id, text, last_seen_at AS "lastSeenAt" FROM memories
      WHERE user_id = ${userId}::uuid AND embedding IS NOT NULL
      ORDER BY embedding <=> ${toSql(vector)}::vector, id
      LIMIT ${limit}`;
  }

  longestUnused(userId: string): Promise<FoundMemory | null> {
    return this.prisma.memory.findFirst({
      where: { userId },
      orderBy: [
        { lastUsedAt: { sort: 'asc', nulls: 'first' } },
        { lastSeenAt: 'desc' },
        { id: 'desc' },
      ],
      select: { id: true, text: true, lastSeenAt: true },
    });
  }

  async markUsed(userId: string, ids: string[], now: Date): Promise<void> {
    await this.prisma.memory.updateMany({
      where: { userId, id: { in: ids } },
      data: { lastUsedAt: now },
    });
  }

  saveForSession(
    userId: string,
    sessionId: string,
    changes: MemoryChange[],
    now: Date,
  ): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      // Two sessions of one learner saved together must both see the limit.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${userId}))`;
      const { count } = await tx.session.updateMany({
        where: { id: sessionId, userId, memoriesMadeAt: null },
        data: { memoriesMadeAt: now },
      });
      if (count === 0) return false;
      for (const change of changes) await apply(tx, userId, sessionId, change);
      await tx.$executeRaw`
        DELETE FROM memories WHERE id IN (
          SELECT id FROM memories WHERE user_id = ${userId}::uuid
          ORDER BY GREATEST(last_seen_at, last_used_at) DESC, id DESC
          OFFSET ${MAX_MEMORIES})`;
      return true;
    });
  }

  async isDone(sessionId: string): Promise<boolean> {
    const where = { id: sessionId, memoriesMadeAt: { not: null } };
    return (await this.prisma.session.count({ where })) > 0;
  }

  withoutVector(limit: number): Promise<{ id: string; text: string }[]> {
    return this.prisma.$queryRaw`
      SELECT id, text FROM memories WHERE embedding IS NULL ORDER BY created_at, id LIMIT ${limit}`;
  }

  setVector(id: string, vector: number[]): Promise<void> {
    return saveVector(this.prisma, id, vector);
  }
}

async function saveVector(
  db: Prisma.TransactionClient,
  id: string,
  vector: number[],
): Promise<void> {
  await db.$executeRaw`
    UPDATE memories SET embedding = ${toSql(vector)}::vector WHERE id = ${id}::uuid`;
}

async function apply(
  tx: Prisma.TransactionClient,
  userId: string,
  sessionId: string,
  change: MemoryChange,
): Promise<void> {
  const { sourceMessageId, saidAt } = change;
  if (change.action === 'repeat') {
    // Not when a later session, saved first, has said it since.
    await tx.memory.updateMany({
      where: { id: change.existingId, userId, lastSeenAt: { lt: saidAt } },
      data: { lastSeenAt: saidAt, sessionId, sourceMessageId },
    });
    return;
  }
  if (change.action === 'replace') {
    await tx.memory.deleteMany({ where: { id: change.existingId, userId } });
  }
  const { id } = await tx.memory.create({
    data: {
      userId,
      kind: change.kind,
      text: change.text,
      sessionId,
      sourceMessageId,
      lastSeenAt: saidAt,
    },
    select: { id: true },
  });
  if (change.embedding) await saveVector(tx, id, change.embedding);
}
