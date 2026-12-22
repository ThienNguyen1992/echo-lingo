import { randomUUID } from 'node:crypto';

import { PrismaLearnerDataRepository } from '../src/persistence/learner-data.repository';
import { PrismaService } from '../src/persistence/prisma.service';

// Feature 015 SC-001 on real PostgreSQL: published events quote the learner and have no foreign key,
// so nothing removes them by cascade.

const url = process.env['CONVERSATION_DB_TEST_URL'];
if (!url) throw new Error('CONVERSATION_DB_TEST_URL is required for the integration tests');

describe('PrismaLearnerDataRepository on PostgreSQL', () => {
  const prisma = new PrismaService({ CONVERSATION_DB_URL: url });
  const doomed = randomUUID();
  const kept = randomUUID();
  const eventIds: string[] = [];

  afterAll(async () => {
    await prisma.outboxEvent.deleteMany({ where: { eventId: { in: eventIds } } });
    await prisma.$disconnect();
  });

  it('removes the outbox events of the learner and only theirs', async () => {
    for (const userId of [doomed, doomed, kept]) {
      const eventId = randomUUID();
      eventIds.push(eventId);
      await prisma.outboxEvent.create({
        data: {
          eventId,
          type: 'session.review_items_ready',
          envelope: { payload: { userId, items: [{ prompt: 'Yesterday I go home.' }] } },
          publishedAt: new Date(), // the relay of a running service leaves it alone
        },
      });
    }

    const rows = await new PrismaLearnerDataRepository(prisma).deleteAllOf(doomed);

    expect(rows.events).toBe(2);
    const left = await prisma.outboxEvent.findMany({ where: { eventId: { in: eventIds } } });
    expect(left.map((e) => e.eventId)).toEqual([eventIds[2]]);
  });
});
