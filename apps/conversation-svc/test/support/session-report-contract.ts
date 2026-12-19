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
