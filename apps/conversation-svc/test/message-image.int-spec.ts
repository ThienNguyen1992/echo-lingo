import { randomUUID } from 'node:crypto';

import { PrismaMessageImageRepository } from '../src/persistence/message-image.repository';
import { PrismaMessageRepository } from '../src/persistence/message.repository';
import { PrismaService } from '../src/persistence/prisma.service';
import { PrismaSessionRepository } from '../src/persistence/session.repository';

import { messageImageContract, stock } from './support/message-image-contract';

// T018, T019 (feature 007): the Prisma adapter and the migration 0006_images against a real,
// migrated conversation_db (`npm run test:int --workspace=conversation-svc`).
// CONVERSATION_DB_TEST_URL is required.

const url = process.env['CONVERSATION_DB_TEST_URL'];
if (!url) throw new Error('CONVERSATION_DB_TEST_URL is required for the integration tests');

describe('message image repository on PostgreSQL', () => {
  const prisma = new PrismaService({ CONVERSATION_DB_URL: url });
  const sessions = new PrismaSessionRepository(prisma);
  const messages = new PrismaMessageRepository(prisma);
  const repository = new PrismaMessageImageRepository(prisma);
  const created: string[] = [];

  afterAll(async () => {
    await prisma.session.deleteMany({ where: { id: { in: created } } });
    await prisma.$disconnect();
  });

  async function session(mode: 'free' | 'image' = 'free') {
    const userId = randomUUID();
    const row = await sessions.create({
      userId,
      mode,
      cefrLevel: 'B1',
      promptVersion: 'free@12',
      ...(mode === 'image' ? { imageTheme: 'markets' as const } : {}),
    });
    created.push(row.id);
    return {
      userId,
      sessionId: row.id,
      async message(author: 'partner' | 'learner' = 'partner') {
        const message = await messages.append(row.id, {
          author,
          content: 'Look at this picture.',
          state: 'complete',
        });
        return message.id;
      },
    };
  }

  messageImageContract(() => ({ repository, session }));

  it('stores the theme of an Image talk and the step of a partner message', async () => {
    const mine = await session('image');
    expect((await sessions.findOwned(mine.sessionId, mine.userId))?.imageTheme).toBe('markets');
    const message = await messages.append(mine.sessionId, {
      author: 'partner',
      content: 'What can you see?',
      state: 'complete',
      imageStep: 2,
    });
    expect(message.imageStep).toBe(2);
    const [stored] = await messages.recent(mine.sessionId, 1);
    expect(stored?.imageStep).toBe(2);
  });

  it('finds the theme of the learner’s newest Image talk, and none for a learner without one', async () => {
    const mine = await session('image');
    expect(await sessions.lastImageTheme(mine.userId)).toBe('markets');
    const second = await sessions.create({
      userId: mine.userId,
      mode: 'image',
      cefrLevel: 'B1',
      promptVersion: 'image@12',
      imageTheme: 'own',
    });
    created.push(second.id);
    expect(await sessions.lastImageTheme(mine.userId)).toBe('own');
    expect(await sessions.lastImageTheme(randomUUID())).toBeNull();
  });

  it('removes the pictures with their message (cascade)', async () => {
    const { sessionId, message } = await session();
    const messageId = await message();
    await repository.saveAll([stock(messageId, 0)]);
    await prisma.session.delete({ where: { id: sessionId } });
    expect((await repository.cardsOfMessages([messageId])).size).toBe(0);
  });

  it('refuses rows that break the rules of the database, even when the application is bypassed', async () => {
    const { message } = await session();
    const messageId = await message();
    const base = {
      messageId,
      position: 0,
      kind: 'stock',
      provider: 'unsplash',
      providerImageId: 'ok',
      url: 'https://images.unsplash.com/a',
      thumbUrl: 'https://images.unsplash.com/b',
      width: 4000,
      height: 2667,
      photographer: 'Lan',
      photographerUrl: 'https://unsplash.com/@lan',
      pageUrl: 'https://unsplash.com/photos/ok',
      subject: 'beach',
    };
    const bad = [
      { ...base, url: 'https://evil.example/a' },
      { ...base, thumbUrl: 'http://images.unsplash.com/a' },
      { ...base, providerImageId: 'a/b' },
      { ...base, provider: 'flickr' },
      { ...base, kind: 'other' },
      { ...base, position: 3 },
      { ...base, width: 900, height: 600 },
      { ...base, width: 2000, height: 3000 },
      { ...base, reportUrl: 'https://api.unsplash.com/photos/a/likes' },
      { ...base, provider: null },
      { ...base, subject: null },
      { ...base, kind: 'upload' },
      { messageId, position: 0, kind: 'upload', url: 'https://images.unsplash.com/a' },
      { messageId, position: 0, kind: 'upload', alt: 'a picture of my dog' },
    ];
    for (const data of bad) {
      await expect(prisma.messageImage.create({ data })).rejects.toThrow();
    }
  });

  it('refuses a step outside 1 to 4, a step on a learner message, and a theme on a free talk', async () => {
    const mine = await session();
    const partner = await mine.message();
    const learner = await mine.message('learner');
    for (const imageStep of [0, 5]) {
      await expect(
        prisma.message.update({ where: { id: partner }, data: { imageStep } }),
      ).rejects.toThrow();
    }
    await expect(
      prisma.message.update({ where: { id: learner }, data: { imageStep: 1 } }),
    ).rejects.toThrow();
    await expect(
      prisma.session.update({ where: { id: mine.sessionId }, data: { imageTheme: 'markets' } }),
    ).rejects.toThrow();
    const image = await session('image');
    await expect(
      prisma.session.update({ where: { id: image.sessionId }, data: { imageTheme: 'unknown' } }),
    ).rejects.toThrow();
  });
});
