import { randomUUID } from 'node:crypto';

import type { TopicSnapshot } from '@echo-lingo/contracts';

import { PrismaMessageRepository } from '../src/persistence/message.repository';
import { PrismaService } from '../src/persistence/prisma.service';
import { PrismaSessionRepository } from '../src/persistence/session.repository';
import { PrismaTopicGenerationRepository } from '../src/topics/prisma-topic-generation.repository';
import { PrismaTopicRepository } from '../src/topics/prisma-topic.repository';
import type { NewOwnTopic, TopicContent } from '../src/topics/topic.repository';
import { PrismaWordUseRepository } from '../src/vocabulary/prisma-word-use.repository';

// T011 (feature 005): the topic and word-use adapters against a real, migrated conversation_db
// (`npm run test:int --workspace=conversation-svc`). CONVERSATION_DB_TEST_URL is required.

const url = process.env['CONVERSATION_DB_TEST_URL'];
if (!url) throw new Error('CONVERSATION_DB_TEST_URL is required for the integration tests');

/** A run marker in titles and slugs, so this run's rows are easy to find and remove. */
const RUN = randomUUID().slice(0, 8);

const content = (title: string, over: Partial<TopicContent> = {}): TopicContent => ({
  title,
  summaryVi: 'Một tình huống để luyện nói.',
  category: 'situations',
  level: 'B1',
  scenario: {
    partnerRole: 'a friendly receptionist',
    learnerRole: 'a hotel guest',
    setting: 'The lobby of a small hotel in the evening.',
    goals: ['Check in', 'Ask about breakfast'],
  },
  targetWords: ['reservation', 'passport', 'check in', 'key card', 'breakfast', 'elevator'].map(
    (text) => ({ text, forms: [] }),
  ),
  ...over,
});

describe('topic repositories on PostgreSQL', () => {
  const prisma = new PrismaService({ CONVERSATION_DB_URL: url });
  const topics = new PrismaTopicRepository(prisma);
  const sessions = new PrismaSessionRepository(prisma);
  const messages = new PrismaMessageRepository(prisma);
  const uses = new PrismaWordUseRepository(prisma);
  const generations = new PrismaTopicGenerationRepository(prisma);

  afterAll(async () => {
    await prisma.topic.deleteMany({ where: { title: { contains: RUN } } });
    await prisma.$disconnect();
  });

  const library = (slug: string, title: string, over: Partial<TopicContent> = {}) =>
    topics.upsertLibrary({
      ...content(`${title} ${RUN}`, over),
      slug: `${slug}-${RUN}`,
      contentHash: 'h1',
    });
  const own = (userId: string, title: string) => {
    const topic: NewOwnTopic = { ...content(`${title} ${RUN}`), request: 'at a hotel' };
    return topics.createOwn(userId, topic);
  };

  it('seeds a library topic once per content hash', async () => {
    expect(await library('hotel', 'Hotel check-in')).toBe('created');
    expect(await library('hotel', 'Hotel check-in')).toBe('unchanged');
    const changed = await topics.upsertLibrary({
      ...content(`Hotel check-in, late ${RUN}`),
      slug: `hotel-${RUN}`,
      contentHash: 'h2',
    });
    expect(changed).toBe('updated');
    const { items } = await topics.listLibrary({ q: `late ${RUN}` }, { skip: 0, take: 24 });
    expect(items.map((t) => t.title)).toEqual([`Hotel check-in, late ${RUN}`]);
  });

  it('filters the library by level, category and title, by title order', async () => {
    await library('cafe', 'A coffee order', { level: 'A2', category: 'everyday' });
    await library('meeting', 'A team meeting', { level: 'B2', category: 'work_study' });

    const byLevel = await topics.listLibrary({ level: 'A2', q: RUN }, { skip: 0, take: 24 });
    expect(byLevel.items.map((t) => t.slug)).toEqual([`cafe-${RUN}`]);
    const byCategory = await topics.listLibrary(
      { category: 'work_study', q: RUN },
      { skip: 0, take: 24 },
    );
    expect(byCategory.items.map((t) => t.slug)).toEqual([`meeting-${RUN}`]);
    const search = await topics.listLibrary({ q: `TEAM MEETING ${RUN}` }, { skip: 0, take: 24 });
    expect(search.total).toBe(1);
    const all = await topics.listLibrary({ q: RUN }, { skip: 0, take: 24 });
    const titles = all.items.map((t) => t.title);
    expect(titles).toEqual([...titles].sort((a, b) => a.localeCompare(b)));
  });

  it('keeps own topics private and lists them newest first', async () => {
    const owner = randomUUID();
    const other = randomUUID();
    const first = await own(owner, 'Returning a phone');
    const second = await own(owner, 'Booking a table');

    expect((await topics.findVisible(first.id, owner))?.request).toBe('at a hotel');
    expect(await topics.findVisible(first.id, other)).toBeNull();
    expect(await topics.updateOwn(first.id, other, content('Stolen'))).toBeNull();
    expect(await topics.deleteOwn(first.id, other)).toBe(false);
    expect((await topics.listOwn(other, { skip: 0, take: 24 })).total).toBe(0);

    const mine = await topics.listOwn(owner, { skip: 0, take: 24 });
    expect(mine.items.map((t) => t.id)).toEqual([second.id, first.id]);
    const library = await topics.listLibrary({ q: RUN }, { skip: 0, take: 24 });
    expect(library.items.some((t) => t.kind === 'own')).toBe(false);

    const updated = await topics.updateOwn(first.id, owner, content(`Returning a laptop ${RUN}`));
    expect(updated?.title).toBe(`Returning a laptop ${RUN}`);
  });

  it('a session keeps its snapshot when its topic is deleted (ON DELETE SET NULL)', async () => {
    const owner = randomUUID();
    const topic = await own(owner, 'Asking for directions');
    const snapshot: TopicSnapshot = { ...content(topic.title), kind: 'own' };
    const session = await sessions.create({
      userId: owner,
      mode: 'custom',
      cefrLevel: 'B1',
      promptVersion: 'custom@3',
      topicId: topic.id,
      topicSnapshot: snapshot,
    });
    expect(session).toMatchObject({ topicId: topic.id, topicSnapshot: snapshot });

    expect(await topics.deleteOwn(topic.id, owner)).toBe(true);
    const after = await sessions.findOwned(session.id, owner);
    expect(after).toMatchObject({ topicId: null, topicSnapshot: snapshot });
  });

  it('refuses a topic conversation without a snapshot (check constraint)', async () => {
    await expect(
      sessions.create({ userId: randomUUID(), mode: 'topic', cefrLevel: 'B1', promptVersion: 'x' }),
    ).rejects.toThrow();
  });

  it('stores each target word once per session, also from two writers at once', async () => {
    const userId = randomUUID();
    const topic = await own(userId, 'Checking in');
    const session = await sessions.create({
      userId,
      mode: 'custom',
      cefrLevel: 'B1',
      promptVersion: 'custom@3',
      topicId: topic.id,
      topicSnapshot: { ...content(topic.title), kind: 'own' },
    });
    const message = await messages.append(session.id, {
      author: 'learner',
      content: 'x',
      state: 'complete',
    });
    const use = { word: 'passport', messageId: message.id };

    const results = await Promise.all([
      uses.insertNew(session.id, [use]),
      uses.insertNew(session.id, [use]),
    ]);
    expect(results.flat()).toEqual(['passport']);
    expect(
      await uses.insertNew(session.id, [use, { word: 'check in', messageId: message.id }]),
    ).toEqual(['check in']);
    expect((await uses.listBySession(session.id)).map((u) => u.word).sort()).toEqual([
      'check in',
      'passport',
    ]);
    expect(await uses.countBySessions([session.id, randomUUID()])).toEqual(
      new Map([[session.id, 2]]),
    );
  });

  it('counts only the attempts inside the window and gives the oldest of them when full', async () => {
    const userId = randomUUID();
    const oldAttempt = new Date('2026-12-10T08:00:00.000Z');
    const firstRecent = new Date('2026-12-12T08:00:00.000Z');
    const secondRecent = new Date('2026-12-12T09:30:00.000Z');
    try {
      await prisma.topicGeneration.createMany({
        data: [oldAttempt, secondRecent, firstRecent].map((createdAt) => ({ userId, createdAt })),
      });
      const now = new Date('2026-12-12T10:00:00.000Z');
      const since = new Date('2026-12-11T09:30:00.000Z');

      expect(await generations.tryRecordAttempt(userId, now, since, 2)).toEqual({
        recorded: false,
        oldest: firstRecent,
      });
      expect(await generations.tryRecordAttempt(userId, now, since, 3)).toEqual({ recorded: true });
    } finally {
      await prisma.topicGeneration.deleteMany({ where: { userId } });
    }
  });

  it('tryRecordAttempt keeps parallel attempts within the limit (advisory lock)', async () => {
    const userId = '00000000-0000-4000-8000-0000000000a9';
    const now = new Date('2026-12-12T10:00:00.000Z');
    const since = new Date('2026-12-11T10:00:00.000Z');
    try {
      const outcomes = await Promise.all(
        Array.from({ length: 8 }, () => generations.tryRecordAttempt(userId, now, since, 3)),
      );
      expect(outcomes.filter((o) => o.recorded)).toHaveLength(3);
      const blocked = outcomes.find((o) => !o.recorded);
      expect(blocked).toEqual({ recorded: false, oldest: now });
      expect(await prisma.topicGeneration.count({ where: { userId } })).toBe(3);
    } finally {
      await prisma.topicGeneration.deleteMany({ where: { userId } });
    }
  });
});
