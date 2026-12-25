import { randomUUID } from 'node:crypto';

import { PrismaService } from '../src/persistence/prisma.service';
import { PrismaSessionReportRepository } from '../src/persistence/session-report.repository';
import { PrismaSessionRepository } from '../src/persistence/session.repository';

import { fakeEventIds, sessionReportContract } from './support/session-report-contract';

// FB-01 (feature 010): tests PrismaSessionReportRepository and migration 0007_session_reports against
// a real PostgreSQL instance (`npm run test:int --workspace=conversation-svc`).
const url = process.env['CONVERSATION_DB_TEST_URL'];
if (!url) throw new Error('CONVERSATION_DB_TEST_URL is required for the integration tests');

describe('SessionReportRepository on PostgreSQL', () => {
  const prisma = new PrismaService({ CONVERSATION_DB_URL: url });
  const sessions = new PrismaSessionRepository(prisma);
  const repository = new PrismaSessionReportRepository(prisma);
  const created: string[] = [];

  afterAll(async () => {
    await prisma.outboxEvent.deleteMany({ where: { eventId: { in: fakeEventIds } } });
    await prisma.session.deleteMany({ where: { id: { in: created } } });
    await prisma.$disconnect();
  });

  sessionReportContract(() => ({
    repository,
    async session() {
      const userId = randomUUID();
      const row = await sessions.create({
        userId,
        mode: 'free',
        cefrLevel: 'B1',
        promptVersion: 'free@12',
      });
      created.push(row.id);
      return { userId, sessionId: row.id };
    },
  }));
});
