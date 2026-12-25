import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

import {
  createEnvelope,
  ROUTING_KEYS,
  SessionDetail,
  TopicDraft,
  USER_ID_HEADER,
} from '@echo-lingo/contracts';
import { Logger } from '@nestjs/common';
import request from 'supertest';

import { UserDataEraser } from '../src/learners/user-data.eraser';
import { UserDeletedConsumer } from '../src/learners/user-deleted.consumer';
import { LearnerDataRepository } from '../src/persistence/learner-data.repository';
import { ReportWorker } from '../src/reports/report.worker';

import { postAudioTurn } from './support/audio';
import type { InMemoryLearnerDataRepository } from './support/in-memory-repositories';
import { baseUrlOf, parseSse } from './support/sse';
import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T007-T008 (feature 015): "user.deleted" erases the learner's rows and recordings here, only theirs.

describe('user.deleted in conversation-svc', () => {
  let t: TestApp;
  let baseUrl: string;

  beforeAll(async () => {
    t = await createTestApp({ TOPIC_GENERATIONS_PER_DAY: '5' });
    baseUrl = await baseUrlOf(t.app);
  });
  afterAll(() => t.close());

  beforeEach(() => {
    t.learners.saveRecordings = true;
    t.recordings.failing = false;
  });

  const http = () => request(t.app.getHttpServer());
  const consumer = () => t.app.get(UserDeletedConsumer);
  const deleted = (userId: string) => createEnvelope(ROUTING_KEYS.USER_DELETED, { userId });

  /** A session with a spoken turn (message + recording), one own topic and one generation count. */
  async function learnerWithData(): Promise<string> {
    const userId = randomUUID();
    const started = await http()
      .post('/sessions')
      .set(USER_ID_HEADER, userId)
      .send({ mode: 'free' })
      .expect(201);
    const sessionId = SessionDetail.parse(started.body).id;
    const res = await postAudioTurn(baseUrl, userId, sessionId, 'say:I went to the market', {
      voice: false,
      mime: 'audio/webm;codecs=opus',
    });
    parseSse(await res.text());
    await sleep(30); // the recording upload runs in the background
    const draft = TopicDraft.parse(
      (
        await http()
          .post('/topics/drafts')
          .set(USER_ID_HEADER, userId)
          .send({ request: 'ordering food at a street stall', level: 'A2' })
          .expect(200)
      ).body,
    );
    await http().post('/topics').set(USER_ID_HEADER, userId).send(draft).expect(201);
    return userId;
  }

  const snapshotOf = (userId: string) => ({
    sessions: [...t.store.sessions.values()].filter((s) => s.userId === userId).length,
    messages: t.store.messages.filter((m) =>
      [...t.store.sessions.values()].some((s) => s.id === m.sessionId && s.userId === userId),
    ).length,
    ownTopics: [...t.store.topics.values()].filter((topic) => topic.ownerId === userId).length,
    generations: t.store.topicGenerations.filter((g) => g.userId === userId).length,
    recordings: [...t.recordings.objects.keys()].filter((key) => key.startsWith(`${userId}/`))
      .length,
  });

  it('erases sessions, messages, own topics, generation counts and recordings of the learner', async () => {
    const doomed = await learnerWithData();
    const kept = await learnerWithData();
    const before = snapshotOf(doomed);
    expect(before.sessions).toBe(1);
    expect(before.messages).toBeGreaterThan(0);
    expect(before.ownTopics).toBe(1);
    expect(before.generations).toBe(1);
    expect(before.recordings).toBeGreaterThan(0);
    const keptBefore = snapshotOf(kept);
    const libraryBefore = [...t.store.topics.values()].filter((x) => x.kind === 'library').length;

    await consumer().onUserDeleted(deleted(doomed));

    expect(snapshotOf(doomed)).toEqual({
      sessions: 0,
      messages: 0,
      ownTopics: 0,
      generations: 0,
      recordings: 0,
    });
    expect(snapshotOf(kept)).toEqual(keptBefore);
    expect([...t.store.topics.values()].filter((x) => x.kind === 'library')).toHaveLength(
      libraryBefore,
    );
    expect(libraryBefore).toBeGreaterThan(0);
  });

  it('is idempotent: the same event twice, or a learner with no data, succeeds and changes nothing', async () => {
    const userId = await learnerWithData();
    const event = deleted(userId);

    await consumer().onUserDeleted(event);
    await expect(consumer().onUserDeleted(event)).resolves.toBeUndefined();
    await expect(consumer().onUserDeleted(deleted(randomUUID()))).resolves.toBeUndefined();
  });

  it('throws when the recording store fails, after the rows are gone; a retry then succeeds', async () => {
    const userId = await learnerWithData();
    t.recordings.failing = true;

    await expect(consumer().onUserDeleted(deleted(userId))).rejects.toThrow();
    expect(snapshotOf(userId).sessions).toBe(0);

    t.recordings.failing = false;
    await consumer().onUserDeleted(deleted(userId));
    expect(snapshotOf(userId).recordings).toBe(0);
  });

  it('throws when the database fails and leaves the recordings for the retry', async () => {
    const userId = await learnerWithData();
    const repo = t.app.get(LearnerDataRepository) as InMemoryLearnerDataRepository;
    repo.failing = true;

    await expect(consumer().onUserDeleted(deleted(userId))).rejects.toThrow('database down');
    expect(snapshotOf(userId).recordings).toBeGreaterThan(0);

    repo.failing = false;
    await consumer().onUserDeleted(deleted(userId));
    expect(snapshotOf(userId)).toMatchObject({ sessions: 0, recordings: 0 });
  });

  it('logs counts only: no learner id, no content (FR-011)', async () => {
    const userId = await learnerWithData();
    const logged: string[] = [];
    const spy = jest.spyOn(Logger.prototype, 'log').mockImplementation((...args: unknown[]) => {
      logged.push(JSON.stringify(args));
    });

    await t.app.get(UserDataEraser).erase(userId);
    spy.mockRestore();

    const lines = logged.join('\n');
    expect(lines).toContain('learner data erased');
    expect(lines).not.toContain(userId);
    expect(lines).not.toContain('market');
  });

  it('a late "session ended" for an erased session stops quietly and creates no report', async () => {
    const userId = await learnerWithData();
    const [session] = [...t.store.sessions.values()].filter((s) => s.userId === userId);
    if (!session) throw new Error('no session');
    await consumer().onUserDeleted(deleted(userId));
    const reportsBefore = t.store.reports.size;

    await t.app.get(ReportWorker).onSessionEnded(
      createEnvelope(ROUTING_KEYS.SESSION_ENDED, {
        userId,
        sessionId: session.id,
        mode: 'free',
        durationSec: 60,
        turnCount: 3,
      }),
    );

    expect(t.store.reports.size).toBe(reportsBefore);
  });
});
