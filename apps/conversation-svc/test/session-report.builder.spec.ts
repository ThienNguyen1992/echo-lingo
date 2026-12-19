import type { LearnerProfileClient } from '../src/learners/learner-profile.client';
import { FAKE_REPORT_ANALYSIS, FakeStructuredLlm } from '../src/llm/fake-structured.llm';
import type { MessageRecord, MistakeRecord } from '../src/persistence/records';
import { PromptBundle } from '../src/prompts/prompt-bundle';
import { SessionReportBuilder } from '../src/reports/session-report.builder';
import { TranscriptAnalyzer } from '../src/reports/transcript-analyzer';

const bundle = PromptBundle.load();

function learnerMsg(
  id: string,
  seq: number,
  content: string,
  extra: Partial<MessageRecord> = {},
): MessageRecord {
  return {
    id,
    sessionId: 'sess-1',
    seq,
    author: 'learner',
    content,
    state: 'complete',
    errorCode: null,
    createdAt: new Date(),
    audioKey: null,
    audioDurationMs: null,
    words: null,
    videoOfferTopic: null,
    imageStep: null,
    ...extra,
  };
}

function makeBuilder(llm: FakeStructuredLlm, pronAvg: number | null = 86.5) {
  const analyzer = new TranscriptAnalyzer(llm, bundle, { TOPIC_GENERATION_TIMEOUT_MS: 5000 });
  const learners = {
    pronunciationAverage: jest.fn().mockResolvedValue(pronAvg),
  } as unknown as LearnerProfileClient;
  return { builder: new SessionReportBuilder(analyzer, learners), learners };
}

describe('SessionReportBuilder (FB-07, FB-11)', () => {
  it('returns status=short with zero LLM calls when the learner spoke fewer than 3 turns', async () => {
    const llm = new FakeStructuredLlm();
    const { builder } = makeBuilder(llm, 78);

    const report = await builder.buildForSession({
      sessionId: 'sess-1',
      userId: 'user-1',
      level: 'B1',
      messages: [
        learnerMsg('m1', 1, 'Hello Sam!'),
        { ...learnerMsg('m2', 2, 'Hi! How are you?'), author: 'partner' },
        learnerMsg('m3', 3, 'I am good, um thanks.'),
      ],
    });

    expect(llm.requests).toHaveLength(0);
    expect(report.status).toBe('short');
    expect(report.wordsPerMinute).toBeNull();
    expect(report.fillerCount).toBe(1);
    expect(report.avgTurnWords).toBe(3.5);
    expect(report.avgPronunciationScore).toBe(78);
    expect(report.vocabulary).toEqual([]);
  });

  it('calls the LLM once for >= 3 learner turns and merges fluency, analysis, and pronunciation', async () => {
    const llm = new FakeStructuredLlm();
    const { builder } = makeBuilder(llm, null);

    const saved: MistakeRecord[] = [
      {
        id: 'mk-1',
        sessionId: 'sess-1',
        messageId: 'm1',
        position: 0,
        kind: 'grammar',
        category: 'tense',
        changesMeaning: true,
        wrong: 'I go',
        corrected: 'Yesterday I went to the supermarket.',
        natural: 'I went grocery shopping yesterday.',
        explanationVi: 'Dùng quá khứ đơn (went) cho sự việc đã xảy ra hôm qua.',
        mode: 'balanced',
        cardShown: true,
        dismissedAt: null,
        createdAt: new Date(),
      },
    ];

    const report = await builder.buildForSession({
      sessionId: 'sess-1',
      userId: 'user-1',
      level: 'B1',
      messages: [
        learnerMsg('m1', 1, 'Yesterday I go to the supermarket.', { audioDurationMs: 3_000 }),
        learnerMsg('m2', 2, 'I bought fresh apples and bananas.', { audioDurationMs: 3_000 }),
        learnerMsg('m3', 3, 'It was like very crowded there.', { audioDurationMs: 3_000 }),
      ],
      savedMistakes: saved,
      pronunciationScores: [80, 90],
    });

    expect(llm.requests).toHaveLength(1);
    expect(report.status).toBe('ready');
    expect(report.summary).toBe(FAKE_REPORT_ANALYSIS.summary);
    expect(report.vocabulary).toEqual(FAKE_REPORT_ANALYSIS.vocabulary);
    expect(report.corrections).toHaveLength(1);
    expect(report.wordsPerMinute).toBe(120);
    expect(report.fillerCount).toBe(1);
    expect(report.avgTurnWords).toBe(6);
    expect(report.avgPronunciationScore).toBe(85);
  });

  it('adds practice minutes, real good phrases and the review items (report v2)', async () => {
    const { builder } = makeBuilder(new FakeStructuredLlm(), null);
    const report = await builder.buildForSession({
      sessionId: 'sess-1',
      userId: 'user-1',
      level: 'B1',
      durationSec: 150,
      messages: [
        { ...learnerMsg('p1', 1, 'That sounds like a plan!'), author: 'partner' },
        learnerMsg('m1', 2, 'Yesterday I go to the supermarket.'),
        learnerMsg('m2', 3, 'I bought fresh apples and bananas.'),
        learnerMsg('m3', 4, 'It was very crowded there.'),
      ],
    });

    expect(report.practiceMinutes).toBe(3);
    expect(report.goodPhrases).toEqual(FAKE_REPORT_ANALYSIS.goodPhrases);
    expect(report.reviewItems.map((item) => item.kind)).toEqual([
      'mistake',
      'word',
      'word',
      'phrase',
    ]);
    expect(report.reviewItems[0]).toMatchObject({ group: 'grammar' });
  });

  it('has no good phrases, no review items from the model and 0 minutes for a short report', async () => {
    const { builder } = makeBuilder(new FakeStructuredLlm());
    const report = await builder.buildForSession({
      sessionId: 'sess-1',
      userId: 'user-1',
      level: 'B1',
      durationSec: null,
      messages: [learnerMsg('m1', 1, 'Hello Sam!')],
    });
    expect(report.goodPhrases).toEqual([]);
    expect(report.reviewItems).toEqual([]);
    expect(report.practiceMinutes).toBe(0);
  });
});
