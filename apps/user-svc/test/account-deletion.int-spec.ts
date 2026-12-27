import { randomBytes, randomUUID } from 'node:crypto';

import { createEnvelope, ROUTING_KEYS } from '@echo-lingo/contracts';
import { OutboxRelay } from '@echo-lingo/nest-common/messaging';

import { Email } from '../src/domain/email';
import { PrismaIdentityRepository } from '../src/persistence/identity.repository';
import { PrismaOutboxRepository } from '../src/persistence/outbox.repository';
import { PrismaService } from '../src/persistence/prisma.service';
import { PrismaRefreshTokenRepository } from '../src/persistence/refresh-token.repository';
import { PrismaUserRepository } from '../src/persistence/user.repository';
import { PrismaReviewCardRepository } from '../src/review/review-card.repository';

import { RecordingOutboxPublisher } from './support/test-app';

// T006 (feature 015): deleting a learner on real PostgreSQL removes every learner-keyed table of
// user_db by cascade, keeps other learners, and stores the `user.deleted` event atomically.
// USER_DB_TEST_URL is required (`npm run test:int --workspace=user-svc`).

const url = process.env['USER_DB_TEST_URL'];
if (!url) throw new Error('USER_DB_TEST_URL is required for the integration tests');

describe('account deletion on PostgreSQL', () => {
  const prisma = new PrismaService({ USER_DB_URL: url });
  const users = new PrismaUserRepository(prisma);
  const tokens = new PrismaRefreshTokenRepository(prisma);
  const identities = new PrismaIdentityRepository(prisma);
  const cards = new PrismaReviewCardRepository(prisma);

  afterAll(() => prisma.$disconnect());

  const newUser = () =>
    users.create({
      email: Email.parse(`del-${randomUUID()}@example.com`),
      passwordHash: 'hash',
      emailVerified: false,
      displayName: 'Del Test',
    });

  const eventFor = (userId: string) => {
    const envelope = createEnvelope(ROUTING_KEYS.USER_DELETED, { userId });
    return { eventId: envelope.eventId, type: envelope.type, envelope };
  };

  /** One row in every table that belongs to a learner. */
  async function fillEverything(userId: string): Promise<void> {
    await tokens.create({
      userId,
      familyId: randomUUID(),
      tokenHash: randomBytes(32).toString('hex'),
      expiresAt: new Date(Date.now() + 60_000),
    });
    await identities.link({
      userId,
      provider: 'google',
      providerSubject: `sub-${randomUUID()}`,
      emailAtLink: 'del@example.com',
    });
    await prisma.progressDaily.create({
      data: { userId, day: new Date('2026-12-19'), minutes: 5, sessions: 1 },
    });
    await prisma.pronunciationGroupScore.create({
      data: {
        userId,
        category: 'th-sounds',
        overall: 70,
        accuracy: 70,
        fluency: 70,
        prosody: 70,
        scoredAt: new Date(),
      },
    });
    await prisma.pronunciationSoundStat.create({
      data: { userId, phone: 's', recent: ['='], updatedAt: new Date() },
    });
    await prisma.sessionProgressWeight.create({
      data: {
        sessionId: randomUUID(),
        userId,
        day: new Date('2026-12-19'),
        durationSec: 60,
        turnCount: 3,
      },
    });
    const card = await prisma.reviewCard.create({
      data: {
        userId,
        itemKey: 'k1',
        kind: 'word',
        itemGroup: 'vocabulary',
        prompt: 'p',
        answer: 'a',
        sourceSessionId: randomUUID(),
      },
    });
    await prisma.reviewLog.create({
      data: {
        cardId: card.id,
        userId,
        rating: 3,
        stateBefore: 0,
        dueBefore: new Date(),
        stabilityAfter: 1,
        difficultyAfter: 1,
        scheduledDaysAfter: 1,
      },
    });
  }

  const countsOf = async (userId: string) => ({
    users: await prisma.user.count({ where: { id: userId } }),
    profiles: await prisma.profile.count({ where: { userId } }),
    refreshTokens: await prisma.refreshToken.count({ where: { userId } }),
    identities: await prisma.authIdentity.count({ where: { userId } }),
    progressDaily: await prisma.progressDaily.count({ where: { userId } }),
    groupScores: await prisma.pronunciationGroupScore.count({ where: { userId } }),
    soundStats: await prisma.pronunciationSoundStat.count({ where: { userId } }),
    sessionWeights: await prisma.sessionProgressWeight.count({ where: { userId } }),
    reviewCards: await prisma.reviewCard.count({ where: { userId } }),
    reviewLogs: await prisma.reviewLog.count({ where: { userId } }),
  });

  it('removes every learner table of the account and nothing of another learner', async () => {
    const doomed = await newUser();
    const kept = await newUser();
    await fillEverything(doomed.id);
    await fillEverything(kept.id);
    expect(Object.values(await countsOf(doomed.id)).every((n) => n === 1)).toBe(true);

    await users.deleteWithEvent(doomed.id, eventFor(doomed.id));

    expect(Object.values(await countsOf(doomed.id)).every((n) => n === 0)).toBe(true);
    expect(Object.values(await countsOf(kept.id)).every((n) => n === 1)).toBe(true);
    expect(await cards.findDue(kept.id, new Date(Date.now() + 86_400_000), 10)).toBeDefined();
  });

  it('stores the user.deleted event with the learner id only, pending, in the same commit', async () => {
    const user = await newUser();
    const event = eventFor(user.id);

    await users.deleteWithEvent(user.id, event);

    const row = await prisma.outboxEvent.findUniqueOrThrow({ where: { eventId: event.eventId } });
    expect(row.type).toBe('user.deleted');
    expect(row.publishedAt).toBeNull();
    expect(row.envelope).toMatchObject({ payload: { userId: user.id } });
    expect(Object.keys((row.envelope as { payload: object }).payload)).toEqual(['userId']);
  });

  it('rolls the deletion back when the outbox row cannot be stored (atomicity)', async () => {
    const first = await newUser();
    const second = await newUser();
    const event = eventFor(first.id);
    await users.deleteWithEvent(first.id, event);

    // Same eventId again: the outbox insert violates its primary key, so the delete must not stick.
    await expect(users.deleteWithEvent(second.id, { ...event })).rejects.toThrow();

    expect(await users.findById(second.id)).not.toBeNull();
  });

  it('fails for an account that does not exist and stores no event', async () => {
    const event = eventFor(randomUUID());

    await expect(users.deleteWithEvent(randomUUID(), event)).rejects.toThrow();

    expect(await prisma.outboxEvent.count({ where: { eventId: event.eventId } })).toBe(0);
  });

  it('the relay publishes the stored event once and marks it published', async () => {
    const user = await newUser();
    const event = eventFor(user.id);
    await users.deleteWithEvent(user.id, event);
    const publisher = new RecordingOutboxPublisher();
    const relay = new OutboxRelay(new PrismaOutboxRepository(prisma), publisher, {
      intervalMs: 60_000,
    });

    await relay.kick();
    await relay.kick();

    expect(
      publisher.published.filter((e) => (e as { eventId: string }).eventId === event.eventId),
    ).toHaveLength(1);
    const row = await prisma.outboxEvent.findUniqueOrThrow({ where: { eventId: event.eventId } });
    expect(row.publishedAt).toBeInstanceOf(Date);
  });
});
