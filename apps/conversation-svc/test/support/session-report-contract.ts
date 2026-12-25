import { randomUUID } from 'node:crypto';

import {
  InvalidSessionReport,
  type NewSessionReport,
  type SessionReportRepository,
} from '../../src/persistence/session-report.repository';

export interface SessionReportTestHarness {
  repository: SessionReportRepository;
  session: () => Promise<{ userId: string; sessionId: string }>;
}

export function readyReport(
  sessionId: string,
  patch: Partial<NewSessionReport> = {},
): NewSessionReport {
  return {
    sessionId,
    status: 'ready',
    summary: 'Bạn nói khá tự nhiên và giữ được nhịp hội thoại tốt.',
    corrections: [
      {
        original: 'Yesterday I go to the market.',
        corrected: 'Yesterday I went to the market.',
        explanationVi: 'Dùng quá khứ đơn "went" cho sự việc xảy ra hôm qua.',
        type: 'grammar',
        category: 'tense',
      },
    ],
    vocabulary: [
      {
        phrase: 'fresh produce',
        meaningVi: 'nông sản tươi sống',
        example: 'They sell fresh produce every morning.',
      },
    ],
    goodPhrases: [{ phrase: 'no worries', meaningVi: 'đừng lo' }],
    reviewItems: [],
    practiceMinutes: 6,
    wordsPerMinute: 112.5,
    fillerCount: 2,
    avgTurnWords: 14.2,
    avgPronunciationScore: 84.5,
    ...patch,
  };
}

/**
 * Shared contract suite for FB-01 `SessionReportRepository` (runs on both in-memory and Prisma).
 */
export function sessionReportContract(setup: () => SessionReportTestHarness): void {
  storageCases(setup);
  reportV2Cases(setup);
  retryCases(setup);
  practiceCases(setup);
  accessCases(setup);
}

/** Pending, finished and short reports are stored and read back as written. */
function storageCases(setup: () => SessionReportTestHarness): void {
  it('creates a pending row idempotently without overwriting a finished report', async () => {
    const { repository, session } = setup();
    const { sessionId, userId } = await session();

    const first = await repository.createPending(sessionId);
    expect(first).toMatchObject({
      status: 'pending',
      summary: '',
      corrections: [],
      vocabulary: [],
      wordsPerMinute: null,
      avgPronunciationScore: null,
    });
    expect((await repository.createPending(sessionId)).id).toBe(first.id);

    const updated = await repository.upsert(readyReport(sessionId));
    expect(updated.id).toBe(first.id);
    expect(updated.status).toBe('ready');
    expect((await repository.createPending(sessionId)).status).toBe('ready');
    expect((await repository.findBySession(userId, sessionId))?.corrections).toHaveLength(1);
  });

  it('supports short reports and nullable wordsPerMinute / avgPronunciationScore', async () => {
    const { repository, session } = setup();
    const { sessionId, userId } = await session();

    const saved = await repository.upsert(
      readyReport(sessionId, {
        status: 'short',
        summary: 'Phiên quá ngắn để phân tích chi tiết.',
        corrections: [],
        vocabulary: [],
        wordsPerMinute: null,
        fillerCount: 0,
        avgTurnWords: 4,
        avgPronunciationScore: null,
      }),
    );

    const loaded = await repository.findBySession(userId, sessionId);
    expect(loaded).toEqual(saved);
    expect(loaded?.wordsPerMinute).toBeNull();
    expect(loaded?.avgPronunciationScore).toBeNull();
    expect(loaded?.analysedRecentOnly).toBe(false);
  });

  it('stores and reads back analysedRecentOnly=true for very long sessions (T076)', async () => {
    const { repository, session } = setup();
    const { sessionId, userId } = await session();

    const saved = await repository.upsert(readyReport(sessionId, { analysedRecentOnly: true }));
    expect(saved.analysedRecentOnly).toBe(true);
    const loaded = await repository.findBySession(userId, sessionId);
    expect(loaded?.analysedRecentOnly).toBe(true);
  });
}

/** The report v2 fields are stored and read back as written, and their limits hold. */
function reportV2Cases(setup: () => SessionReportTestHarness): void {
  it('stores good phrases, review items and practice minutes (report v2)', async () => {
    const { repository, session } = setup();
    const { sessionId, userId } = await session();
    const reviewItems = [
      {
        itemKey: '0123456789abcdef',
        kind: 'mistake' as const,
        group: 'grammar' as const,
        prompt: 'Yesterday I go to the market.',
        answer: 'Yesterday I went to the market.',
      },
    ];
    await repository.upsert(readyReport(sessionId, { reviewItems }));

    const loaded = await repository.findBySession(userId, sessionId);
    expect(loaded?.goodPhrases).toEqual([{ phrase: 'no worries', meaningVi: 'đừng lo' }]);
    expect(loaded?.reviewItems).toEqual(reviewItems);
    expect(loaded?.practiceMinutes).toBe(6);
    expect(loaded?.corrections[0]?.category).toBe('tense');
  });

  it('refuses negative minutes and too many phrases or review items', async () => {
    const { repository, session } = setup();
    const { sessionId } = await session();
    const phrase = { phrase: 'no worries', meaningVi: 'đừng lo' };
    const item = {
      itemKey: '0123456789abcdef',
      kind: 'word' as const,
      group: 'vocabulary' as const,
      prompt: 'p',
      answer: 'a',
    };
    for (const patch of [
      { practiceMinutes: -1 },
      { practiceMinutes: 1.5 },
      { goodPhrases: Array.from({ length: 7 }, () => phrase) },
      { reviewItems: Array.from({ length: 41 }, () => item) },
    ]) {
      await expect(repository.upsert(readyReport(sessionId, patch))).rejects.toBeInstanceOf(
        InvalidSessionReport,
      );
    }
  });
}

const PRACTICE = {
  listening: [
    {
      messageId: '2b6f1f63-1e8a-4f5d-8c8e-6b0e4f1f2a77',
      sentence: 'Where did you go yesterday?',
      question: 'What does the partner ask about?',
      options: ['Yesterday', 'Tomorrow', 'Next week'],
      correctIndex: 0,
      hintVi: 'Nghe từ chỉ thời gian.',
    },
  ],
  speakAgain: null,
};
const GOAL_RESULTS = [{ goal: 'Ask for a refund', reached: false, hintVi: 'Hãy thử lại.' }];

/** The two exercises and the goal results are saved as they are, and read back as null when absent (phase 4). */
function practiceCases(setup: () => SessionReportTestHarness): void {
  it('keeps the practice and goal results, and reads null when the report has none', async () => {
    const { repository, session } = setup();
    const { sessionId, userId } = await session();

    await repository.upsert(readyReport(sessionId));
    const plain = await repository.findBySession(userId, sessionId);
    expect(plain?.practice).toBeNull();
    expect(plain?.goalResults).toBeNull();

    await repository.upsert({
      ...readyReport(sessionId),
      practice: PRACTICE,
      goalResults: GOAL_RESULTS,
    });
    const full = await repository.findBySession(userId, sessionId);
    expect(full?.practice).toEqual(PRACTICE);
    expect(full?.goalResults).toEqual(GOAL_RESULTS);

    // A report made again without them clears them (a "Try again" that no longer gets the exercises).
    await repository.upsert(readyReport(sessionId));
    const cleared = await repository.findBySession(userId, sessionId);
    expect(cleared?.practice).toBeNull();
    expect(cleared?.goalResults).toBeNull();
  });

  it('refuses more than 5 listening items or more than 4 goal results', async () => {
    const { repository, session } = setup();
    const { sessionId } = await session();
    const item = PRACTICE.listening[0] as (typeof PRACTICE.listening)[number];
    await expect(
      repository.upsert({
        ...readyReport(sessionId),
        practice: { listening: Array.from({ length: 6 }, () => item), speakAgain: null },
      }),
    ).rejects.toThrow();
    const goal = GOAL_RESULTS[0] as (typeof GOAL_RESULTS)[number];
    await expect(
      repository.upsert({
        ...readyReport(sessionId),
        goalResults: Array.from({ length: 5 }, () => goal),
      }),
    ).rejects.toThrow();
  });
}

/** Ids of the fake retry events: a real database must not keep them (the relay stops at such a row). */
export const fakeEventIds: string[] = [];

const anEvent = () => {
  const eventId = randomUUID();
  fakeEventIds.push(eventId);
  return { eventId, type: 'session.report_requested', envelope: { eventId } };
};

/** A report that could not be made ends as unavailable and may be tried again up to 3 times (FR-018, FR-031). */
function retryCases(setup: () => SessionReportTestHarness): void {
  it('ends a report as unavailable with the kind of failure, and never over a finished one', async () => {
    const { repository, session } = setup();
    const { sessionId, userId } = await session();

    const failed = await repository.markUnavailable(sessionId, 'timeout');
    expect(failed).toMatchObject({ status: 'unavailable', failureKind: 'timeout', retryCount: 0 });
    expect((await repository.findBySession(userId, sessionId))?.status).toBe('unavailable');

    await repository.upsert(readyReport(sessionId));
    expect(await repository.markUnavailable(sessionId, 'unavailable')).toBeNull();
    const kept = await repository.findBySessionId(sessionId);
    expect(kept).toMatchObject({ status: 'ready', failureKind: null });
  });

  it('turns an unavailable report back into pending three times, then refuses', async () => {
    const { repository, session } = setup();
    const { sessionId, userId } = await session();
    await repository.markUnavailable(sessionId, 'unavailable');

    for (const retriesLeft of [2, 1, 0]) {
      expect(await repository.requestRetry(userId, sessionId, anEvent)).toEqual({
        outcome: 'accepted',
        retriesLeft,
      });
      expect(await repository.findBySessionId(sessionId)).toMatchObject({
        status: 'pending',
        failureKind: null,
      });
      await repository.markUnavailable(sessionId, 'unavailable');
    }
    expect(await repository.requestRetry(userId, sessionId, anEvent)).toEqual({ outcome: 'limit' });
    expect((await repository.findBySessionId(sessionId))?.retryCount).toBe(3);
  });

  it('answers missing for a stranger or no report, and not_unavailable for any other state', async () => {
    const { repository, session } = setup();
    const { sessionId, userId } = await session();

    expect(await repository.requestRetry(userId, sessionId, anEvent)).toEqual({
      outcome: 'missing',
    });
    await repository.createPending(sessionId);
    expect(await repository.requestRetry(userId, sessionId, anEvent)).toEqual({
      outcome: 'not_unavailable',
    });
    await repository.markUnavailable(sessionId, 'blocked');
    expect(await repository.requestRetry(randomUUID(), sessionId, anEvent)).toEqual({
      outcome: 'missing',
    });
    await repository.upsert(readyReport(sessionId));
    expect(await repository.requestRetry(userId, sessionId, anEvent)).toEqual({
      outcome: 'not_unavailable',
    });
  });
}

/** Only the owner reads a report, and bad numbers never reach storage. */
function accessCases(setup: () => SessionReportTestHarness): void {
  it('enforces session ownership on learner reads while allowing internal worker lookup', async () => {
    const { repository, session } = setup();
    const { sessionId, userId } = await session();
    await repository.upsert(readyReport(sessionId));

    expect(await repository.findBySession(randomUUID(), sessionId)).toBeNull();
    expect(await repository.findBySession(userId, randomUUID())).toBeNull();
    expect((await repository.findBySessionId(sessionId))?.sessionId).toBe(sessionId);
  });

  it('rejects invalid metrics before touching storage', async () => {
    const { repository, session } = setup();
    const { sessionId } = await session();
    for (const patch of [
      { wordsPerMinute: -1 },
      { fillerCount: 1.5 },
      { avgPronunciationScore: 101 },
    ]) {
      await expect(repository.upsert(readyReport(sessionId, patch))).rejects.toThrow(
        InvalidSessionReport,
      );
    }
  });
}
