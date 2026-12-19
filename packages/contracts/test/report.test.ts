import { describe, expect, it } from 'vitest';

import {
  GoodPhrase,
  REPORT_LIMITS,
  REVIEW_GROUPS,
  ReadySessionReport,
  ReportCorrection,
  ReviewItem,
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
});
