import { randomUUID } from 'node:crypto';

import { DbNull } from '../src/generated/prisma/internal/prismaNamespace';
import type { PrismaService } from '../src/persistence/prisma.service';
import type {
  ReportCorrectionItem,
  SessionReportRecord,
  SessionReportStatus,
} from '../src/persistence/records';
import { PrismaSessionReportRepository } from '../src/persistence/session-report.repository';

import {
  InMemorySessionReportRepository,
  InMemorySessionRepository,
  InMemoryStore,
} from './support/in-memory-repositories';
import { readyReport, sessionReportContract } from './support/session-report-contract';

describe('SessionReportRepository (in memory)', () => {
  sessionReportContract(() => {
    const store = new InMemoryStore();
    const sessions = new InMemorySessionRepository(store);
    return {
      repository: new InMemorySessionReportRepository(store),
      async session() {
        const userId = randomUUID();
        const row = await sessions.create({
          userId,
          mode: 'free',
          cefrLevel: 'B1',
          promptVersion: 'free@12',
        });
        return { userId, sessionId: row.id };
      },
    };
  });
});

interface FakeRow extends Omit<
  SessionReportRecord,
  'corrections' | 'vocabulary' | 'goodPhrases' | 'reviewItems'
> {
  corrections: unknown;
  vocabulary: unknown;
  goodPhrases: unknown;
  reviewItems: unknown;
}

/** What PostgreSQL fills in for the columns a create leaves out (their defaults). */
const ROW_DEFAULTS = {
  summary: '',
  corrections: [],
  vocabulary: [],
  goodPhrases: [],
  reviewItems: [],
  practiceMinutes: 0,
  practice: null,
  goalResults: null,
  retryCount: 0,
  failureKind: null,
  wordsPerMinute: null,
  fillerCount: 0,
  avgTurnWords: 0,
  avgPronunciationScore: null,
  analysedRecentOnly: false,
};

/** PostgreSQL stores `DbNull` as SQL NULL and gives `null` back: the fake does the same. */
function nulled<T extends Record<string, unknown>>(data: T): T {
  const out: Record<string, unknown> = { ...data };
  for (const key of ['practice', 'goalResults']) {
    if (key in out && (out[key] === DbNull || out[key] === undefined)) out[key] = null;
  }
  return out as T;
}

function newRow(create: Partial<FakeRow> & { sessionId: string; status: SessionReportStatus }) {
  return { ...ROW_DEFAULTS, ...nulled(create), id: randomUUID(), createdAt: new Date() } as FakeRow;
}

function createFakePrisma(sessions: Map<string, string>) {
  const rows = new Map<string, FakeRow>();
  const delegate = {
    upsert: ({
      where,
      create,
      update,
    }: {
      where: { sessionId: string };
      create: Partial<FakeRow> & { sessionId: string; status: SessionReportStatus };
      update: Partial<FakeRow>;
    }) => {
      const existing = rows.get(where.sessionId);
      const next: FakeRow = existing ? { ...existing, ...nulled(update) } : newRow(create);
      rows.set(where.sessionId, next);
      return Promise.resolve({ ...next });
    },
    createMany: ({ data }: { data: Array<{ sessionId: string; status: SessionReportStatus }> }) => {
      let count = 0;
      for (const item of data) {
        if (rows.has(item.sessionId)) continue;
        count += 1;
        rows.set(item.sessionId, {
          id: randomUUID(),
          sessionId: item.sessionId,
          status: item.status,
          summary: '',
          corrections: [],
          vocabulary: [],
          goodPhrases: [],
          reviewItems: [],
          practiceMinutes: 0,
          practice: null,
          goalResults: null,
          retryCount: 0,
          failureKind: null,
          wordsPerMinute: null,
          fillerCount: 0,
          avgTurnWords: 0,
          avgPronunciationScore: null,
          analysedRecentOnly: false,
          createdAt: new Date(),
        });
      }
      return Promise.resolve({ count });
    },
    findUniqueOrThrow: ({ where }: { where: { sessionId: string } }) => {
      const found = rows.get(where.sessionId);
      if (!found) return Promise.reject(new Error('not found'));
      return Promise.resolve({ ...found });
    },
    findFirst: ({ where }: { where: { sessionId: string; session?: { userId: string } } }) => {
      const owner = sessions.get(where.sessionId);
      if (where.session && owner !== where.session.userId) return Promise.resolve(null);
      const found = rows.get(where.sessionId);
      return Promise.resolve(found ? { ...found } : null);
    },
    findUnique: ({ where }: { where: { sessionId: string } }) => {
      const found = rows.get(where.sessionId);
      return Promise.resolve(found ? { ...found } : null);
    },
    updateMany: ({
      where,
      data,
    }: {
      where: { id: string; status: SessionReportStatus; retryCount: number };
      data: Partial<FakeRow>;
    }) => {
      const found = [...rows.values()].find(
        (row) =>
          row.id === where.id && row.status === where.status && row.retryCount === where.retryCount,
      );
      if (found) rows.set(found.sessionId, { ...found, ...data });
      return Promise.resolve({ count: found ? 1 : 0 });
    },
  };
  const prisma = {
    sessionReport: delegate,
    outboxEvent: { create: () => Promise.resolve({}) },
    $transaction: <T>(work: (tx: unknown) => Promise<T>) => work(prisma),
  };
  return prisma as unknown as PrismaService;
}

describe('PrismaSessionReportRepository (adapter contract)', () => {
  sessionReportContract(() => {
    const owners = new Map<string, string>();
    return {
      repository: new PrismaSessionReportRepository(createFakePrisma(owners)),
      session() {
        const userId = randomUUID();
        const sessionId = randomUUID();
        owners.set(sessionId, userId);
        return Promise.resolve({ userId, sessionId });
      },
    };
  });

  it('reads a mistake stored before report v2 (no category) as "other"', async () => {
    const owners = new Map<string, string>();
    const repository = new PrismaSessionReportRepository(createFakePrisma(owners));
    const sessionId = randomUUID();
    owners.set(sessionId, randomUUID());
    const old = { original: 'a', corrected: 'b', explanationVi: 'c', type: 'grammar' };
    await repository.upsert(
      readyReport(sessionId, { corrections: [old as unknown as ReportCorrectionItem] }),
    );
    expect((await repository.findBySessionId(sessionId))?.corrections[0]?.category).toBe('other');
  });
});
