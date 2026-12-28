import { randomUUID } from 'node:crypto';

import { Email } from '../src/domain/email';
import { PrismaService } from '../src/persistence/prisma.service';
import { PrismaProgressRepository } from '../src/persistence/progress.repository';
import type { AttemptToRecord } from '../src/persistence/progress.repository';
import { PrismaUserRepository } from '../src/persistence/user.repository';

// T070 (feature 008): the progress adapter against a real, migrated user_db (needs
// USER_DB_TEST_URL; run by `npm run test:int --workspace=user-svc`).

const url = process.env['USER_DB_TEST_URL'];
if (!url) throw new Error('USER_DB_TEST_URL is required for the integration tests');

describe('Prisma progress repository on PostgreSQL', () => {
  const prisma = new PrismaService({ USER_DB_URL: url });
  const users = new PrismaUserRepository(prisma);
  const progress = new PrismaProgressRepository(prisma);
  const created: string[] = [];
  const eventIds: string[] = [];

  afterAll(async () => {
    // Deleting the learners cascades to their progress rows.
    await prisma.user.deleteMany({ where: { id: { in: created } } });
    await prisma.processedEvent.deleteMany({ where: { eventId: { in: eventIds } } });
    await prisma.$disconnect();
  });

  async function learner(): Promise<string> {
    const user = await users.create({
      email: Email.parse(`prog-${randomUUID()}@example.com`),
      passwordHash: 'hash',
      emailVerified: false,
      displayName: 'Progress Test',
    });
    created.push(user.id);
    return user.id;
  }

  function attempt(userId: string, overrides: Partial<AttemptToRecord> = {}): AttemptToRecord {
    const eventId = overrides.eventId ?? randomUUID();
    eventIds.push(eventId);
    return {
      eventId,
      type: 'pronunciation.assessed',
      userId,
      category: 'th-sounds',
      day: '2026-12-15',
      scores: { overall: 70, accuracy: 68, fluency: 80, prosody: 60 },
      occurredAt: new Date('2026-12-15T05:00:00.000Z'),
      ...overrides,
    };
  }

  const withOverall = (overall: number) => ({
    overall,
    accuracy: overall,
    fluency: overall,
    prosody: overall,
  });

  it('an empty learner reads average null and no groups', async () => {
    const id = await learner();
    expect(await progress.readProgress(id, '2026-12-15')).toEqual({
      today: { day: '2026-12-15', attempts: 0, average: null },
      groups: [],
    });
  });

  it('appends each sound, keeps the newest 20 and counts a duplicate event once', async () => {
    const id = await learner();
    const first = attempt(id, {
      sounds: [
        { expected: 's', heard: '' },
        { expected: 'θ', heard: 't' },
      ],
    });
    expect(await progress.recordAttempt(first)).toBe('recorded');
    expect(await progress.recordAttempt(first)).toBe('duplicate');
    const right = Array.from({ length: 25 }, () => ({ expected: 's', heard: 's' }));
    await progress.recordAttempt(attempt(id, { sounds: right.slice(0, 19) }));
    expect(await progress.readSounds(id)).toEqual(
      expect.arrayContaining([
        { phone: 'θ', recent: ['t'] },
        { phone: 's', recent: ['', ...Array<string>(19).fill('=')] },
      ]),
    );
    await progress.recordAttempt(attempt(id, { sounds: [{ expected: 's', heard: 'z' }] }));
    const s = (await progress.readSounds(id)).find((row) => row.phone === 's');
    expect(s?.recent).toEqual([...Array<string>(19).fill('='), 'z']);
    // A first write longer than the history keeps only its newest 20.
    const other = await learner();
    await progress.recordAttempt(attempt(other, { sounds: right }));
    expect((await progress.readSounds(other))[0]?.recent).toHaveLength(20);
  });

  it('records the processed id, the day and the group in one go', async () => {
    const id = await learner();
    const first = attempt(id, { scores: withOverall(60) });
    expect(await progress.recordAttempt(first)).toBe('recorded');
    expect(
      await prisma.processedEvent.findUnique({ where: { eventId: first.eventId } }),
    ).toMatchObject({ type: 'pronunciation.assessed' });
    const later = attempt(id, {
      scores: withOverall(90),
      occurredAt: new Date('2026-12-15T05:01:00.000Z'),
    });
    expect(await progress.recordAttempt(later)).toBe('recorded');
    const read = await progress.readProgress(id, '2026-12-15');
    expect(read.today).toEqual({ day: '2026-12-15', attempts: 2, average: 75 });
    expect(read.groups).toHaveLength(1);
    expect(read.groups[0]).toMatchObject({ category: 'th-sounds', overall: 90 });
  });

  it('a duplicate eventId changes nothing', async () => {
    const id = await learner();
    const once = attempt(id);
    expect(await progress.recordAttempt(once)).toBe('recorded');
    expect(await progress.recordAttempt(once)).toBe('duplicate');
    expect((await progress.readProgress(id, '2026-12-15')).today.attempts).toBe(1);
  });

  it('an older event does not overwrite the latest group score but still counts as an attempt', async () => {
    const id = await learner();
    await progress.recordAttempt(attempt(id, { scores: withOverall(90) }));
    await progress.recordAttempt(
      attempt(id, { scores: withOverall(10), occurredAt: new Date('2026-12-15T01:00:00.000Z') }),
    );
    const read = await progress.readProgress(id, '2026-12-15');
    expect(read.groups[0]?.overall).toBe(90);
    expect(read.today.attempts).toBe(2);
  });

  it('concurrent attempts add up exactly (one atomic statement)', async () => {
    const id = await learner();
    const overalls = Array.from({ length: 12 }, (_, i) => 40 + i * 5);
    const outcomes = await Promise.all(
      overalls.map((overall) =>
        progress.recordAttempt(
          attempt(id, {
            scores: withOverall(overall),
            occurredAt: new Date(Date.UTC(2026, 11, 15, 5, 0, overall)),
          }),
        ),
      ),
    );
    expect(outcomes.every((outcome) => outcome === 'recorded')).toBe(true);
    const { today } = await progress.readProgress(id, '2026-12-15');
    expect(today.attempts).toBe(12);
    expect(today.average).toBeCloseTo(overalls.reduce((a, b) => a + b, 0) / 12, 9);
  });

  it('a deleted learner is skipped and nothing is left behind', async () => {
    const id = await learner();
    await prisma.user.delete({ where: { id } });
    const gone = attempt(id);
    expect(await progress.recordAttempt(gone)).toBe('skipped');
    // The transaction was rolled back, so the id is not remembered either.
    expect(await prisma.processedEvent.findUnique({ where: { eventId: gone.eventId } })).toBeNull();
  });

  it('reads only the learner’s own rows', async () => {
    const [a, b] = [await learner(), await learner()];
    await progress.recordAttempt(attempt(a, { category: 'th-sounds' }));
    await progress.recordAttempt(attempt(b, { category: 'final-consonants' }));
    expect((await progress.readProgress(a, '2026-12-15')).groups.map((g) => g.category)).toEqual([
      'th-sounds',
    ]);
    expect((await progress.readProgress(b, '2026-12-15')).groups.map((g) => g.category)).toEqual([
      'final-consonants',
    ]);
  });

  it('deleting a learner removes their progress rows', async () => {
    const id = await learner();
    await progress.recordAttempt(attempt(id));
    await prisma.user.delete({ where: { id } });
    expect(await prisma.progressDaily.count({ where: { userId: id } })).toBe(0);
    expect(await prisma.pronunciationGroupScore.count({ where: { userId: id } })).toBe(0);
  });
});
