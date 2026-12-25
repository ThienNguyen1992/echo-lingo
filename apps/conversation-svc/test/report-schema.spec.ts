import { MistakeKind } from '@echo-lingo/contracts';

import {
  REPORT_ANALYSIS_JSON_SCHEMA,
  REPORT_LIMITS,
  ReportAnalysisSchema,
  ReportCorrectionSchema,
  ReportVocabularySchema,
} from '../src/reports/report-schema';

describe('report-schema (FB-04)', () => {
  it('enforces length bounds and MistakeKind on corrections, vocabulary, and summary', () => {
    expect(REPORT_ANALYSIS_JSON_SCHEMA).toMatchObject({ type: 'object' });
    expect(MistakeKind.options).toEqual(['grammar', 'wording', 'pronunciation']);

    expect(
      ReportCorrectionSchema.safeParse({
        original: 'a'.repeat(REPORT_LIMITS.original.max + 1),
        corrected: 'ok',
        explanationVi: 'ngắn gọn',
        type: 'grammar',
      }).success,
    ).toBe(false);

    expect(
      ReportCorrectionSchema.safeParse({
        original: 'Yesterday I go.',
        corrected: 'Yesterday I went.',
        explanationVi: 'Dùng quá khứ đơn.',
        type: 'spelling',
      }).success,
    ).toBe(false);

    expect(
      ReportVocabularySchema.safeParse({
        phrase: ' '.repeat(3),
        meaningVi: 'nghĩa',
        example: 'An example.',
      }).success,
    ).toBe(false);

    expect(
      ReportAnalysisSchema.safeParse({
        summary: 'a'.repeat(REPORT_LIMITS.summary.max + 1),
        corrections: [],
        vocabulary: [],
      }).success,
    ).toBe(false);
  });
});
