import { describe, expect, it } from 'vitest';

import {
  GoalResult,
  GoodPhrase,
  ListeningItem,
  ReportPractice,
  SpeakAgain,
  REPORT_LIMITS,
  REVIEW_GROUPS,
  ReadySessionReport,
  REPORT_RETRY_LIMIT,
  ReportCorrection,
  ReportRetryAccepted,
  ReviewItem,
  UnavailableSessionReport,
  SessionReportResponse,
} from '../src/index.js';

const sessionId = '7d1b9c0e-3f55-4c1c-8a76-0a1b2c3d4e5f';

const report = {
  sessionId,
  status: 'ready',
  summary: 'Bạn nói tốt.',
  corrections: [
    {
      original: 'I very like it',
      corrected: 'I really like it',
      explanationVi: 'Dùng really trước động từ.',
      type: 'wording',
      category: 'word_choice',
    },
  ],
  vocabulary: [{ phrase: 'pick up', meaningVi: 'lấy', example: 'Pick up the milk.' }],
  reviewTable: { pronunciation: 0, grammar: 0, vocabulary: 1, expression: 0 },
  pointsToPractise: 1,
  practiceMinutes: 4,
  wordsPerMinute: null,
  fillerCount: 0,
  avgTurnWords: 6.5,
  avgPronunciationScore: null,
  createdAt: '2026-12-19T10:00:00.000Z',
};

describe('report contracts (feature 010)', () => {
  it('accepts a report and fills defaults for the fields reports had before v2', () => {
    const parsed = ReadySessionReport.parse(report);
    expect(parsed.goodPhrases).toEqual([]);
    expect(parsed.reviewItems).toEqual([]);
    expect(parsed.analysedRecentOnly).toBe(false);
    expect(REPORT_LIMITS.analysisTurns).toBe(60);
  });

  it('keeps analysedRecentOnly=true when the conversation exceeded the analysis turn limit', () => {
    const parsed = ReadySessionReport.parse({ ...report, analysedRecentOnly: true });
    expect(parsed.analysedRecentOnly).toBe(true);
  });

  it('reads an old mistake without a category as "other"', () => {
    const old = ReportCorrection.parse({
      original: 'a',
      corrected: 'b',
      explanationVi: 'c',
      type: 'grammar',
    });
    expect(old.category).toBe('other');
  });

  it('rejects an unknown category and a text that is too long', () => {
    expect(
      ReportCorrection.safeParse({ ...report.corrections[0], category: 'spelling' }).success,
    ).toBe(false);
    expect(
      ReportCorrection.safeParse({
        ...report.corrections[0],
        explanationVi: 'x'.repeat(REPORT_LIMITS.explanationVi.max + 1),
      }).success,
    ).toBe(false);
  });

  it('limits the lists', () => {
    const phrase = { phrase: 'no worries', meaningVi: 'đừng lo' };
    expect(GoodPhrase.safeParse(phrase).success).toBe(true);
    expect(
      ReadySessionReport.safeParse({
        ...report,
        goodPhrases: Array.from({ length: REPORT_LIMITS.maxGoodPhrases + 1 }, () => phrase),
      }).success,
    ).toBe(false);
  });

  it('checks the review item key and group', () => {
    const item = {
      itemKey: '0123456789abcdef',
      kind: 'mistake',
      group: 'grammar',
      prompt: 'I go',
      answer: 'I went',
    };
    expect(ReviewItem.safeParse(item).success).toBe(true);
    expect(ReviewItem.safeParse({ ...item, itemKey: 'xyz' }).success).toBe(false);
    expect(ReviewItem.safeParse({ ...item, group: 'spelling' }).success).toBe(false);
    expect(REVIEW_GROUPS).toEqual(['pronunciation', 'grammar', 'vocabulary', 'expression']);
  });

  it('tells a pending report from a ready one', () => {
    expect(SessionReportResponse.parse({ sessionId, status: 'pending' }).status).toBe('pending');
    expect(SessionReportResponse.parse(report).status).toBe('ready');
    expect(SessionReportResponse.safeParse({ ...report, status: 'unknown' }).success).toBe(false);
  });

  it('describes an unavailable report with the tries left (0 to 3)', () => {
    expect(REPORT_RETRY_LIMIT).toBe(3);
    const body = { sessionId, status: 'unavailable', retriesLeft: 3 };
    expect(UnavailableSessionReport.parse(body).retriesLeft).toBe(3);
    expect(SessionReportResponse.parse(body).status).toBe('unavailable');
    expect(UnavailableSessionReport.safeParse({ ...body, retriesLeft: 4 }).success).toBe(false);
    expect(UnavailableSessionReport.safeParse({ ...body, retriesLeft: -1 }).success).toBe(false);
    expect(
      ReportRetryAccepted.safeParse({ sessionId, status: 'pending', retriesLeft: 2 }).success,
    ).toBe(true);
  });

  describe('practice and goal results (feature 010 phase 4)', () => {
    const item = {
      messageId: '2b6f1f63-1e8a-4f5d-8c8e-6b0e4f1f2a77',
      sentence: 'Where did you go yesterday?',
      question: 'What does the partner ask about?',
      options: ['Yesterday', 'Tomorrow', 'Next week'],
      correctIndex: 0,
      hintVi: 'Nghe từ chỉ thời gian.',
    };
    const speakAgain = {
      situation: 'You are at a shop and want to return a shirt.',
      hintVi: 'Hãy nói bạn muốn trả áo.',
      targetPhrases: ['I went to the shop', 'pick up'],
      basedOn: 'corrections',
    };

    it('reads a report without them as null (reports made before phase 4)', () => {
      const parsed = ReadySessionReport.parse(report);
      expect(parsed.practice).toBeNull();
      expect(parsed.goalResults).toBeNull();
    });

    it('accepts a listening item with 3 options and an index from 0 to 2 only', () => {
      expect(ListeningItem.safeParse(item).success).toBe(true);
      expect(ListeningItem.safeParse({ ...item, options: ['a', 'b'] }).success).toBe(false);
      expect(ListeningItem.safeParse({ ...item, options: ['a', 'b', 'c', 'd'] }).success).toBe(
        false,
      );
      expect(ListeningItem.safeParse({ ...item, correctIndex: 3 }).success).toBe(false);
      expect(ListeningItem.safeParse({ ...item, correctIndex: -1 }).success).toBe(false);
    });

    it('allows 2 to 5 target phrases in a speak-again exercise', () => {
      expect(SpeakAgain.safeParse(speakAgain).success).toBe(true);
      expect(SpeakAgain.safeParse({ ...speakAgain, targetPhrases: ['one'] }).success).toBe(false);
      const six = Array.from({ length: 6 }, (_, i) => `phrase ${i}`);
      expect(SpeakAgain.safeParse({ ...speakAgain, targetPhrases: six }).success).toBe(false);
      expect(SpeakAgain.safeParse({ ...speakAgain, basedOn: 'other' }).success).toBe(false);
    });

    it('holds at most 5 listening items and a null speak-again', () => {
      expect(ReportPractice.safeParse({ listening: [item], speakAgain: null }).success).toBe(true);
      const six = Array.from({ length: 6 }, () => item);
      expect(ReportPractice.safeParse({ listening: six, speakAgain: null }).success).toBe(false);
    });

    it('describes a goal result and rides in the report body', () => {
      const reached = {
        goal: 'Ask for a refund',
        reached: true,
        evidence: 'I would like a refund, please.',
        evidenceMessageId: item.messageId,
      };
      expect(GoalResult.safeParse(reached).success).toBe(true);
      expect(
        GoalResult.safeParse({ goal: 'Ask for a refund', reached: false, hintVi: 'Thử lại.' })
          .success,
      ).toBe(true);
      const body = ReadySessionReport.parse({
        ...report,
        practice: { listening: [item], speakAgain },
        goalResults: [reached],
      });
      expect(body.practice?.listening).toHaveLength(1);
      expect(body.goalResults?.[0]?.evidenceMessageId).toBe(item.messageId);
      expect(body.weaknessPractice).toBeUndefined();
    });

    it('accepts an optional weaknessPractice block on a ready report while keeping old payloads valid', () => {
      expect(SessionReportResponse.parse(report).status).toBe('ready');
      const withWeakness = SessionReportResponse.parse({
        ...report,
        weaknessPractice: {
          items: [{ key: 'tense', nameVi: 'Thì của động từ', count: 0 }],
          improved: ['tense'],
        },
      });
      expect(withWeakness.status).toBe('ready');
      if (withWeakness.status === 'ready') {
        expect(withWeakness.weaknessPractice?.items[0]?.count).toBe(0);
      }
    });
  });
});
