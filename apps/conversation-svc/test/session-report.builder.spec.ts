import { FAKE_REPORT_ANALYSIS, FakeStructuredLlm } from '../src/llm/fake-structured.llm';
import { LlmError } from '../src/llm/llm-provider';
import type { MessageRecord, MistakeRecord } from '../src/persistence/records';
import { PromptBundle } from '../src/prompts/prompt-bundle';
import { PracticeGenerator } from '../src/reports/practice-generator';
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

function makeBuilder(llm: FakeStructuredLlm) {
  const analyzer = new TranscriptAnalyzer(llm, bundle, { TOPIC_GENERATION_TIMEOUT_MS: 5000 });
  const practice = new PracticeGenerator(llm, bundle, { TOPIC_GENERATION_TIMEOUT_MS: 5000 });
  return { builder: new SessionReportBuilder(analyzer, practice) };
}

describe('SessionReportBuilder (FB-07, FB-11)', () => {
  it('returns status=short with zero LLM calls when the learner spoke fewer than 3 turns', async () => {
    const llm = new FakeStructuredLlm();
    const { builder } = makeBuilder(llm);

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
    expect(report.avgPronunciationScore).toBeNull();
    expect(report.vocabulary).toEqual([]);
  });

  it('calls the LLM for the analysis and the practice for >= 3 learner turns and merges fluency, analysis, and pronunciation', async () => {
    const llm = new FakeStructuredLlm();
    const { builder } = makeBuilder(llm);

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

    expect(llm.requests.map((r) => r.purpose)).toEqual(['report_analysis', 'report_practice']);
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
    const { builder } = makeBuilder(new FakeStructuredLlm());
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

  describe('practice (phase 4)', () => {
    const partnerLines = ['Where did you go?', 'What did you buy there?', 'Was it crowded?'];
    const talk = () => [
      ...partnerLines.map((line, i) => ({
        ...learnerMsg(`p${i + 1}`, i * 2 + 1, line),
        author: 'partner' as const,
      })),
      learnerMsg('m1', 2, 'Yesterday I go to the supermarket.'),
      learnerMsg('m2', 4, 'I bought fresh apples and bananas.'),
      learnerMsg('m3', 6, 'It was very crowded there.'),
    ];

    it('stores the exercises made from the stored partner turns', async () => {
      const { builder } = makeBuilder(new FakeStructuredLlm());
      const report = await builder.buildForSession({
        sessionId: 'sess-1',
        userId: 'user-1',
        level: 'B1',
        messages: talk(),
      });
      expect(report.status).toBe('ready');
      expect(report.practice?.listening.map((item) => item.sentence)).toEqual(partnerLines);
      expect(report.practice?.speakAgain?.targetPhrases).toHaveLength(2);
      expect(report.goalResults).toBeNull(); // no learner-made topic
    });

    it('does not call the practice model for a short report', async () => {
      const llm = new FakeStructuredLlm();
      const { builder } = makeBuilder(llm);
      const report = await builder.buildForSession({
        sessionId: 'sess-1',
        userId: 'user-1',
        level: 'B1',
        messages: [learnerMsg('m1', 1, 'Hello Sam!')],
      });
      expect(report.status).toBe('short');
      expect(report.practice).toBeNull();
      expect(report.goalResults).toBeNull();
      expect(llm.requests).toHaveLength(0);
    });

    it('keeps the report ready, with no practice, when the practice call fails (FR-014)', async () => {
      const llm = new FakeStructuredLlm();
      const original = llm.generateObject.bind(llm);
      jest.spyOn(llm, 'generateObject').mockImplementation((req, signal) => {
        return req.purpose === 'report_practice'
          ? Promise.reject(new LlmError('unavailable', 'down', { transient: true }))
          : original(req, signal);
      });
      const { builder } = makeBuilder(llm);
      const report = await builder.buildForSession({
        sessionId: 'sess-1',
        userId: 'user-1',
        level: 'B1',
        messages: talk(),
      });
      expect(report.status).toBe('ready');
      expect(report.summary).toBe(FAKE_REPORT_ANALYSIS.summary);
      expect(report.practice).toBeNull();
      expect(report.goalResults).toBeNull();
    });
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

  describe('session pronunciation score (T074, FR-010)', () => {
    it('averages valid session pronunciation scores rounded to 1 decimal place', async () => {
      const { builder } = makeBuilder(new FakeStructuredLlm());
      const report = await builder.buildForSession({
        sessionId: 'sess-1',
        userId: 'user-1',
        level: 'B1',
        messages: [learnerMsg('m1', 1, 'Hello Sam!')],
        pronunciationScores: [81, 84.33],
      });
      expect(report.avgPronunciationScore).toBe(82.7);
    });

    it('returns null when no session scores are passed instead of falling back to user-svc', async () => {
      const { builder } = makeBuilder(new FakeStructuredLlm());
      const report = await builder.buildForSession({
        sessionId: 'sess-1',
        userId: 'user-1',
        level: 'B1',
        messages: [learnerMsg('m1', 1, 'Hello Sam!')],
      });
      expect(report.avgPronunciationScore).toBeNull();
    });

    it('ignores non-finite or out-of-range pronunciation scores and returns null if none remain', async () => {
      const { builder } = makeBuilder(new FakeStructuredLlm());
      const mixed = await builder.buildForSession({
        sessionId: 'sess-1',
        userId: 'user-1',
        level: 'B1',
        messages: [learnerMsg('m1', 1, 'Hello Sam!')],
        pronunciationScores: [Number.NaN, Number.POSITIVE_INFINITY, -1, 101, 70, 81],
      });
      expect(mixed.avgPronunciationScore).toBe(75.5);

      const allInvalid = await builder.buildForSession({
        sessionId: 'sess-1',
        userId: 'user-1',
        level: 'B1',
        messages: [learnerMsg('m1', 1, 'Hello Sam!')],
        pronunciationScores: [Number.NaN, -5, 105],
      });
      expect(allInvalid.avgPronunciationScore).toBeNull();
    });
  });

  describe('analysedRecentOnly propagation (T076)', () => {
    it('sets analysedRecentOnly=true when usable turns exceed 60 and false otherwise', async () => {
      const { builder } = makeBuilder(new FakeStructuredLlm());
      const longTalk = Array.from({ length: 62 }, (_, i) => ({
        ...learnerMsg(`m-${i}`, i + 1, `Learner turn ${i + 1}.`),
        author: (i % 2 === 0 ? 'partner' : 'learner') as 'partner' | 'learner',
      }));
      const longReport = await builder.buildForSession({
        sessionId: 'sess-long',
        userId: 'user-1',
        level: 'B1',
        messages: longTalk,
      });
      expect(longReport.analysedRecentOnly).toBe(true);

      const normalReport = await builder.buildForSession({
        sessionId: 'sess-normal',
        userId: 'user-1',
        level: 'B1',
        messages: longTalk.slice(0, 60),
      });
      expect(normalReport.analysedRecentOnly).toBe(false);
    });
  });
});
