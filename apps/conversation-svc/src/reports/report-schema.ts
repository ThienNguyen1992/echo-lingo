import {
  GoodPhrase,
  PRACTICE_LIMITS,
  REPORT_LIMITS,
  ReportCorrection,
  ReportWord,
  TOPIC_LIMITS,
} from '@echo-lingo/contracts';
import type { ReadySessionReport } from '@echo-lingo/contracts';
import { z } from 'zod';

/**
 * The report shapes live in `packages/contracts` (shared with the gateway and the web app). This file
 * keeps the names conversation-svc already uses and adds the shape of the model's answer.
 */
export { REPORT_LIMITS };

/** One mistake of the report, reused from feature 012 `mistakes` or found by the analysis. */
export const ReportCorrectionSchema = ReportCorrection;
export type { ReportCorrection };

/** One useful word or phrase learned/encountered in the conversation. */
export const ReportVocabularySchema = ReportWord;
export type ReportVocabulary = ReportWord;

/** Structured JSON output requested from the LLM during post-session transcript analysis (FB-04, report v2). */
export const ReportAnalysisSchema = z.object({
  summary: z.string().trim().min(REPORT_LIMITS.summary.min).max(REPORT_LIMITS.summary.max),
  corrections: z.array(ReportCorrectionSchema).max(REPORT_LIMITS.maxCorrections),
  vocabulary: z.array(ReportVocabularySchema).max(REPORT_LIMITS.maxVocabulary),
  /** Natural phrases of the partner; a model that leaves them out still gives a usable report. */
  goodPhrases: z.array(GoodPhrase).max(REPORT_LIMITS.maxGoodPhrases).default([]),
});
export type ReportAnalysis = z.infer<typeof ReportAnalysisSchema>;

/**
 * What the practice call (`report-practice`) answers (research R4 to R6). The model points at turns by
 * short references (`P1`, `L2`), never writes the played sentence, and code checks every reference
 * against the stored transcript before anything is kept.
 */
export const PracticeAnswerSchema = z.object({
  listening: z
    .array(
      z.object({
        ref: z.string().trim().min(1).max(12),
        question: z.string().trim().min(1).max(PRACTICE_LIMITS.question.max),
        options: z.array(z.string().trim().min(1).max(PRACTICE_LIMITS.option.max)).length(3),
        correctIndex: z.int().min(0).max(2),
        hintVi: z.string().trim().min(1).max(PRACTICE_LIMITS.hintVi.max),
      }),
    )
    .max(PRACTICE_LIMITS.maxListening + 3),
  speakAgain: z
    .object({
      situation: z.string().trim().min(1).max(PRACTICE_LIMITS.situation.max),
      hintVi: z.string().trim().min(1).max(PRACTICE_LIMITS.hintVi.max),
      targetPhrases: z.array(z.string().trim().min(1).max(REPORT_LIMITS.phrase.max)).max(8),
    })
    .nullable(),
  goals: z
    .array(
      z.object({
        index: z.int().min(0),
        reached: z.boolean(),
        evidenceRef: z.string().trim().min(1).max(12).nullable(),
        hintVi: z.string().trim().max(PRACTICE_LIMITS.hintVi.max).nullable(),
      }),
    )
    .max(TOPIC_LIMITS.goals.max),
});
export type PracticeAnswer = z.infer<typeof PracticeAnswerSchema>;

export const PRACTICE_JSON_SCHEMA = z.toJSONSchema(PracticeAnswerSchema) as Record<string, unknown>;

/** JSON Schema passed to `StructuredLlm` (`responseJsonSchema` / Ollama `format`). */
export const REPORT_ANALYSIS_JSON_SCHEMA = z.toJSONSchema(ReportAnalysisSchema) as Record<
  string,
  unknown
>;

/** Readiness states of an asynchronous session report. */
export const SESSION_REPORT_STATUSES = ['pending', 'ready', 'short'] as const;
export const SessionReportStatusSchema = z.enum(SESSION_REPORT_STATUSES);

/** `GET /api/sessions/:id/report` answers 200 with this once the report is `ready` or `short`. */
export type SessionReportPayload = ReadySessionReport;
