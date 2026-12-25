import { randomUUID } from 'node:crypto';

import { PrismaMessageVideoRepository } from '../src/persistence/message-video.repository';
import { PrismaMessageRepository } from '../src/persistence/message.repository';
import { PrismaService } from '../src/persistence/prisma.service';
import { PrismaSessionRepository } from '../src/persistence/session.repository';

import { card, messageVideoContract } from './support/message-video-contract';

// T013 (feature 006): the Prisma adapter against a real, migrated conversation_db
// (`npm run test:int --workspace=conversation-svc`). CONVERSATION_DB_TEST_URL is required.

const url = process.env['CONVERSATION_DB_TEST_URL'];
if (!url) throw new Error('CONVERSATION_DB_TEST_URL is required for the integration tests');

describe('message video repository on PostgreSQL', () => {
  const prisma = new PrismaService({ CONVERSATION_DB_URL: url });
  const sessions = new PrismaSessionRepository(prisma);
  const messages = new PrismaMessageRepository(prisma);
  const repository = new PrismaMessageVideoRepository(prisma);
  const created: string[] = [];

  afterAll(async () => {
    await prisma.session.deleteMany({ where: { id: { in: created } } });
    await prisma.$disconnect();
  });

  async function partnerMessage(topic: string | null = 'how pho is made') {
    const userId = randomUUID();
    const session = await sessions.create({
      userId,
      mode: 'free',
      cefrLevel: 'B1',
      promptVersion: 'free@7',
    });
    created.push(session.id);
    const message = await messages.append(session.id, {
      author: 'partner',
      content: 'Would you like to watch a short video?',
      state: 'complete',
      videoOfferTopic: topic,
    });
    return { userId, sessionId: session.id, messageId: message.id };
  }

  messageVideoContract(() => ({ repository, partnerMessage }));

  it('stores and returns the offer topic of a partner message', async () => {
    const { sessionId } = await partnerMessage('sushi');
    const [stored] = await messages.recent(sessionId, 1);
    expect(stored?.videoOfferTopic).toBe('sushi');
  });

  it('removes the cards with their message (cascade)', async () => {
    const { sessionId, messageId } = await partnerMessage();
    await repository.saveAll([card(messageId, 0)]);
    await prisma.session.delete({ where: { id: sessionId } });
    expect((await repository.cardsOfMessages([messageId])).size).toBe(0);
  });

  it('refuses rows that break the rules of the database', async () => {
    const { messageId, sessionId } = await partnerMessage();
    const bad = [
      { ...card(messageId, 0), videoId: 'a/b' },
      { ...card(messageId, 0), durationSec: 1201 },
      { ...card(messageId, 0), thumbnailUrl: 'https://evil.example.com/x.jpg' },
      { ...card(messageId, 3) },
    ];
    for (const item of bad) {
      await expect(repository.saveAll([item])).rejects.toThrow();
    }
    // An offer topic only belongs on a partner message, and is never empty.
    const learner = await messages.append(sessionId, {
      author: 'learner',
      content: 'Hi',
      state: 'complete',
    });
    await expect(
      prisma.message.update({ where: { id: learner.id }, data: { videoOfferTopic: 'sushi' } }),
    ).rejects.toThrow();
    await expect(
      prisma.message.update({ where: { id: messageId }, data: { videoOfferTopic: '' } }),
    ).rejects.toThrow();
  });
});
