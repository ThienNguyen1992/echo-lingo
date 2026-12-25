import { z } from 'zod';

import { Uuid } from './common.js';
import { MISTAKE_LIMITS, MistakeCategory, MistakeKind } from './corrections.js';
import { WeaknessPracticeReport } from './weakness.js';

/** Feature 010 (data-model.md SessionReport): length and size limits of a report. */
export const REPORT_LIMITS = {
  summary: { min: 1, max: 600 },
  original: MISTAKE_LIMITS.said,
  corrected: MISTAKE_LIMITS.corrected,
  explanationVi: MISTAKE_LIMITS.explanationVi,
  phrase: { min: 1, max: 120 },
  meaningVi: { min: 1, max: 200 },
  example: { min: 1, max: 300 },
  maxCorrections: 15,
  maxVocabulary: 10,
  maxGoodPhrases: 6,
  maxReviewItems: 40,
  /** Latest usable turns sent to `report-analysis` for very long conversations (edge case). */
  analysisTurns: 60,
} as const;

const bounded = ({ min, max }: { min: number; max: number }) => z.string().trim().min(min).max(max);

/** One mistake of the report; `category` decides its group in the "to review" table (research R2). */
export const ReportCorrection = z.object({
  original: bounded(REPORT_LIMITS.original),
  corrected: bounded(REPORT_LIMITS.corrected),
  explanationVi: bounded(REPORT_LIMITS.explanationVi),
  type: MistakeKind,
  /** Reports stored before report v2 have none: they read as `other`. */
  category: MistakeCategory.default('other'),
});
export type ReportCorrection = z.infer<typeof ReportCorrection>;

/** A useful word or phrase met in the conversation. */
export const ReportWord = z.object({
  phrase: bounded(REPORT_LIMITS.phrase),
  meaningVi: bounded(REPORT_LIMITS.meaningVi),
  example: bounded(REPORT_LIMITS.example),
});
export type ReportWord = z.infer<typeof ReportWord>;

/** A natural phrase the partner used (it must occur in a partner turn, research R3). */
export const GoodPhrase = z.object({
  phrase: bounded(REPORT_LIMITS.phrase),
  meaningVi: bounded(REPORT_LIMITS.meaningVi),
});
export type GoodPhrase = z.infer<typeof GoodPhrase>;

/** The four groups of the teacher's "to review" table. */
export const REVIEW_GROUPS = ['pronunciation', 'grammar', 'vocabulary', 'expression'] as const;
export const ReviewGroup = z.enum(REVIEW_GROUPS);
export type ReviewGroup = z.infer<typeof ReviewGroup>;

/** What a review item is made from. */
export const REVIEW_KINDS = ['mistake', 'word', 'phrase'] as const;
export const ReviewKind = z.enum(REVIEW_KINDS);
export type ReviewKind = z.infer<typeof ReviewKind>;

/**
 * One thing worth reviewing, in the stable form feature 011 will import (research R8). `itemKey` is the
 * same for the same item on every run, so the queue can skip what it already holds.
 */
export const ReviewItem = z.object({
  itemKey: z.string().regex(/^[0-9a-f]{16}$/),
  kind: ReviewKind,
  group: ReviewGroup,
  prompt: bounded({ min: 1, max: 1000 }),
  answer: bounded({ min: 1, max: 1000 }),
  example: bounded(REPORT_LIMITS.example).optional(),
});
export type ReviewItem = z.infer<typeof ReviewItem>;

/** Counts of the "to review" table: always the counts of `reviewItems` by group (research R2). */
export const ReviewTable = z.object({
  pronunciation: z.int().min(0),
  grammar: z.int().min(0),
  vocabulary: z.int().min(0),
  expression: z.int().min(0),
});
export type ReviewTable = z.infer<typeof ReviewTable>;

/** Feature 010 (data-model.md ReportPractice, GoalResult): limits of the exercises and goal results. */
export const PRACTICE_LIMITS = {
  /** A listening exercise needs at least this many usable partner sentences, else the list is empty. */
  minListening: 3,
  maxListening: 5,
  /** Only short partner turns are played, so a "sentence" stays a sentence. */
  maxSentence: 300,
  question: { min: 1, max: 140 },
  option: { min: 1, max: 120 },
  hintVi: { min: 1, max: 200 },
  situation: { min: 1, max: 300 },
  minTargets: 2,
  maxTargets: 5,
  evidence: { min: 1, max: 500 },
} as const;

/** One listening question: the sentence is the stored partner turn, copied by code (research R4). */
export const ListeningItem = z.object({
  messageId: Uuid,
  sentence: bounded({ min: 1, max: PRACTICE_LIMITS.maxSentence }),
  question: bounded(PRACTICE_LIMITS.question),
  options: z.array(bounded(PRACTICE_LIMITS.option)).length(3),
  correctIndex: z.int().min(0).max(2),
  hintVi: bounded(PRACTICE_LIMITS.hintVi),
});
export type ListeningItem = z.infer<typeof ListeningItem>;

/** A new situation that needs the words and structures the learner just corrected (research R5). */
export const SpeakAgain = z.object({
  situation: bounded(PRACTICE_LIMITS.situation),
  hintVi: bounded(PRACTICE_LIMITS.hintVi),
  targetPhrases: z
    .array(bounded(REPORT_LIMITS.phrase))
    .min(PRACTICE_LIMITS.minTargets)
    .max(PRACTICE_LIMITS.maxTargets),
  basedOn: z.enum(['corrections', 'vocabulary']),
});
export type SpeakAgain = z.infer<typeof SpeakAgain>;

/** Both exercises; answers are never stored (clarification 1). */
export const ReportPractice = z.object({
  listening: z.array(ListeningItem).max(PRACTICE_LIMITS.maxListening),
  speakAgain: SpeakAgain.nullable(),
});
export type ReportPractice = z.infer<typeof ReportPractice>;

/** One goal of a learner-made topic: reached only with a learner sentence as evidence (research R6). */
export const GoalResult = z.object({
  goal: z.string().trim().min(1),
  reached: z.boolean(),
  evidence: bounded(PRACTICE_LIMITS.evidence).optional(),
  evidenceMessageId: Uuid.optional(),
  hintVi: bounded(PRACTICE_LIMITS.hintVi).optional(),
});
export type GoalResult = z.infer<typeof GoalResult>;

/** `GET /sessions/:id/report` while the report is being made (202). */
export const PendingSessionReport = z.object({
  sessionId: Uuid,
  status: z.literal('pending'),
});
export type PendingSessionReport = z.infer<typeof PendingSessionReport>;

/** How many times a learner may press "Try again" on one report (data-model.md SessionReport.retry_count). */
export const REPORT_RETRY_LIMIT = 3;

/** Why a report could not be made; only the kind, never learner text. */
export const REPORT_FAILURE_KINDS = [
  'timeout',
  'unavailable',
  'invalid_answer',
  'blocked',
] as const;
export const ReportFailureKind = z.enum(REPORT_FAILURE_KINDS);
export type ReportFailureKind = z.infer<typeof ReportFailureKind>;

/** `GET /sessions/:id/report` when the retries are used up (200): the page says so and offers "Try again". */
export const UnavailableSessionReport = z.object({
  sessionId: Uuid,
  status: z.literal('unavailable'),
  retriesLeft: z.int().min(0).max(REPORT_RETRY_LIMIT),
});
export type UnavailableSessionReport = z.infer<typeof UnavailableSessionReport>;

/** `POST /sessions/:id/report/retry` (202): the report is being made again. */
export const ReportRetryAccepted = z.object({
  sessionId: Uuid,
  status: z.literal('pending'),
  retriesLeft: z.int().min(0).max(REPORT_RETRY_LIMIT),
});
export type ReportRetryAccepted = z.infer<typeof ReportRetryAccepted>;

/** `GET /sessions/:id/report` when the report is done (200): `ready` or the `short` form. */
export const ReadySessionReport = z.object({
  sessionId: Uuid,
  status: z.enum(['ready', 'short']),
  summary: z.string().max(REPORT_LIMITS.summary.max),
  corrections: z.array(ReportCorrection).max(REPORT_LIMITS.maxCorrections),
  vocabulary: z.array(ReportWord).max(REPORT_LIMITS.maxVocabulary),
  goodPhrases: z.array(GoodPhrase).max(REPORT_LIMITS.maxGoodPhrases).default([]),
  reviewItems: z.array(ReviewItem).max(REPORT_LIMITS.maxReviewItems).default([]),
  reviewTable: ReviewTable,
  pointsToPractise: z.int().min(0),
  practiceMinutes: z.int().min(0),
  /** `null` when the practice call was not made, failed, or the report is `short` (reports before phase 4 too). */
  practice: ReportPractice.nullable().default(null),
  /** `null` unless the topic is learner-made and has goals. */
  goalResults: z.array(GoalResult).nullable().default(null),
  wordsPerMinute: z.number().min(0).nullable(),
  fillerCount: z.int().min(0),
  avgTurnWords: z.number().min(0),
  avgPronunciationScore: z.number().min(0).max(100).nullable(),
  /** True when the session exceeded `REPORT_LIMITS.analysisTurns` and only the latest 60 usable turns were analysed. */
  analysedRecentOnly: z.boolean().default(false),
  /** Feature 014 (contracts/rest-and-errors.md "Report"): present only when the session targeted weaknesses. */
  weaknessPractice: WeaknessPracticeReport.optional(),
  createdAt: z.iso.datetime(),
});
export type ReadySessionReport = z.infer<typeof ReadySessionReport>;

export const SessionReportResponse = z.discriminatedUnion('status', [
  PendingSessionReport,
  UnavailableSessionReport,
  ReadySessionReport,
]);
export type SessionReportResponse = z.infer<typeof SessionReportResponse>;
