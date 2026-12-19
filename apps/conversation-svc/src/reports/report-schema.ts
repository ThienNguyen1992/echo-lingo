import { MISTAKE_LIMITS, MistakeKind, Uuid } from '@echo-lingo/contracts';
import { z } from 'zod';

/**
 * Internal Zod proposal for feature 010 (FB-04) session reports, matching the style of
 * `packages/contracts/src/corrections.ts`. Kept inside `conversation-svc` until `packages/contracts`
 * is updated for web & gateway.
 */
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
} as const;

const bounded = ({ min, max }: { min: number; max: number }) => z.string().trim().min(min).max(max);

/** One mistake summary entry returned by report analysis or reused from feature 012 `mistakes`. */
export const ReportCorrectionSchema = z.object({
  original: bounded(REPORT_LIMITS.original),
  corrected: bounded(REPORT_LIMITS.corrected),
  explanationVi: bounded(REPORT_LIMITS.explanationVi),
  type: MistakeKind,
});
export type ReportCorrection = z.infer<typeof ReportCorrectionSchema>;

/** One useful word or phrase learned/encountered in the conversation. */
export const ReportVocabularySchema = z.object({
  phrase: bounded(REPORT_LIMITS.phrase),
  meaningVi: bounded(REPORT_LIMITS.meaningVi),
  example: bounded(REPORT_LIMITS.example),
});
export type ReportVocabulary = z.infer<typeof ReportVocabularySchema>;

/** Structured JSON output requested from the LLM during post-session transcript analysis (FB-04). */
export const ReportAnalysisSchema = z.object({
  summary: bounded(REPORT_LIMITS.summary),
  corrections: z.array(ReportCorrectionSchema).max(REPORT_LIMITS.maxCorrections),
  vocabulary: z.array(ReportVocabularySchema).max(REPORT_LIMITS.maxVocabulary),
});
export type ReportAnalysis = z.infer<typeof ReportAnalysisSchema>;

/** JSON Schema passed to `StructuredLlm` (`responseJsonSchema` / Ollama `format`). */
export const REPORT_ANALYSIS_JSON_SCHEMA = z.toJSONSchema(ReportAnalysisSchema) as Record<
  string,
  unknown
>;

/** Readiness states of an asynchronous session report (candidate for `packages/contracts`). */
export const SESSION_REPORT_STATUSES = ['pending', 'ready', 'short'] as const;
export const SessionReportStatusSchema = z.enum(SESSION_REPORT_STATUSES);

/**
 * Full REST/socket report payload candidate for `packages/contracts`:
 * - `GET /api/sessions/:id/report` (202 `{ status: 'pending' }`, 200 full report)
 * - WebSocket `report:ready` (`{ sessionId }`)
 */
export const SessionReportSchema = z.object({
  sessionId: Uuid,
  status: SessionReportStatusSchema,
  summary: z.string().max(REPORT_LIMITS.summary.max),
  corrections: z.array(ReportCorrectionSchema),
  vocabulary: z.array(ReportVocabularySchema),
  wordsPerMinute: z.number().min(0).nullable(),
  fillerCount: z.number().int().min(0),
  avgTurnWords: z.number().min(0),
  avgPronunciationScore: z.number().min(0).max(100).nullable(),
  createdAt: z.iso.datetime(),
});
export type SessionReportPayload = z.infer<typeof SessionReportSchema>;
