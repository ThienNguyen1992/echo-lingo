import type { CefrLevel, TopicSnapshot } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import type { MessageRecord, MistakeRecord, ReportCorrectionItem } from '../persistence/records';
import type { NewSessionReport } from '../persistence/session-report.repository';

import { calculateFluencyMetrics } from './fluency-metrics';
import type { FluencyMetrics } from './fluency-metrics';
import { PracticeGenerator } from './practice-generator';
import type { PracticeResult } from './practice-generator';
import type { ReportAnalysis } from './report-schema';
import { buildReviewItems } from './review-items';
import { TranscriptAnalyzer } from './transcript-analyzer';

/** Minimum non-failed learner turns required for full LLM transcript feedback (`FB-11`). */
export const MIN_FULL_REPORT_TURNS = 3;

const SHORT_SUMMARY_VI =
  'Phiên trò chuyện còn ngắn (dưới 3 lượt của bạn). Hãy nói thêm vào lần sau để nhận phân tích chi tiết hơn.';

export interface BuildReportInput {
  sessionId: string;
  userId: string;
  level: CefrLevel;
  messages: readonly Pick<
    MessageRecord,
    'id' | 'author' | 'content' | 'state' | 'audioDurationMs' | 'words'
  >[];
  savedMistakes?: readonly MistakeRecord[];
  /** Optional per-turn pronunciation scores collected in the session; `null` when none exist (FR-010). */
  pronunciationScores?: readonly number[];
  /** Length of the session in seconds; it gives the practice minutes of the report. */
  durationSec?: number | null;
  /** The topic as the session started it: its goals are judged only for a learner-made one. */
  topic?: TopicSnapshot | null;
  signal?: AbortSignal;
}

/**
 * Builder pattern (https://refactoring.guru/design-patterns/builder): assembles the parts of a
 * `NewSessionReport` step by step without mixing database concerns into calculation logic.
 */
export class SessionReportDraftBuilder {
  private fluency: FluencyMetrics = { wordsPerMinute: null, fillerCount: 0, avgTurnWords: 0 };
  private status: NewSessionReport['status'] = 'ready';
  private analysis: ReportAnalysis = {
    summary: '',
    corrections: [],
    vocabulary: [],
    goodPhrases: [],
  };
  private practiceMinutes = 0;
  private practiceResult: PracticeResult = { practice: null, goalResults: null };
  private avgPronunciationScore: number | null = null;
  private analysedRecentOnly = false;

  constructor(private readonly sessionId: string) {}

  withFluency(metrics: FluencyMetrics): this {
    this.fluency = metrics;
    return this;
  }

  withStatus(status: NewSessionReport['status']): this {
    this.status = status;
    return this;
  }

  withAnalysis(analysis: ReportAnalysis): this {
    this.analysis = analysis;
    return this;
  }

  withPronunciationScore(score: number | null): this {
    this.avgPronunciationScore = score;
    return this;
  }

  withDuration(durationSec: number | null | undefined): this {
    this.practiceMinutes = durationSec && durationSec > 0 ? Math.round(durationSec / 60) : 0;
    return this;
  }

  withPractice(result: PracticeResult): this {
    this.practiceResult = result;
    return this;
  }

  withAnalysedRecentOnly(recentOnly: boolean): this {
    this.analysedRecentOnly = recentOnly;
    return this;
  }

  build(): NewSessionReport {
    return {
      sessionId: this.sessionId,
      status: this.status,
      summary: this.analysis.summary,
      corrections: this.analysis.corrections,
      vocabulary: this.analysis.vocabulary,
      goodPhrases: this.analysis.goodPhrases,
      reviewItems: buildReviewItems(this.analysis),
      practiceMinutes: this.practiceMinutes,
      practice: this.practiceResult.practice,
      goalResults: this.practiceResult.goalResults,
      wordsPerMinute: this.fluency.wordsPerMinute,
      fillerCount: this.fluency.fillerCount,
      avgTurnWords: this.fluency.avgTurnWords,
      avgPronunciationScore: this.avgPronunciationScore,
      analysedRecentOnly: this.analysedRecentOnly,
    };
  }
}

/**
 * Director / Builder service (`FB-07`, `FB-11`): combines code fluency metrics (P2), feature 008
 * pronunciation scores, and LLM transcript analysis (P4). Sessions with fewer than 3 learner turns
 * return a concise `short` report without calling the LLM.
 */
@Injectable()
export class SessionReportBuilder {
  constructor(
    private readonly analyzer: TranscriptAnalyzer,
    private readonly practice: PracticeGenerator,
  ) {}

  async buildForSession(input: BuildReportInput): Promise<NewSessionReport> {
    const learnerTurns = input.messages.filter(
      (m) => m.author === 'learner' && m.state !== 'failed' && m.content.trim().length > 0,
    );
    const fluency = calculateFluencyMetrics(learnerTurns);
    const pronunciation = this.resolvePronunciation(input.pronunciationScores);

    const builder = new SessionReportDraftBuilder(input.sessionId)
      .withFluency(fluency)
      .withPronunciationScore(pronunciation)
      .withDuration(input.durationSec);

    if (learnerTurns.length < MIN_FULL_REPORT_TURNS) {
      return builder
        .withStatus('short')
        .withAnalysis({
          summary: SHORT_SUMMARY_VI,
          corrections: savedCorrectionsOf(learnerTurns, input.savedMistakes ?? []),
          vocabulary: [],
          goodPhrases: [],
        })
        .build();
    }

    const analysis = await this.analyzer.analyse({
      level: input.level,
      messages: input.messages,
      savedMistakes: input.savedMistakes,
      signal: input.signal,
    });
    // A failed practice call never fails the report: it just has no exercises (FR-014).
    const practice = await this.practice.generate({
      level: input.level,
      messages: input.messages,
      corrections: analysis.corrections,
      vocabulary: analysis.vocabulary,
      topic: input.topic ?? null,
      signal: input.signal,
    });
    return builder
      .withStatus('ready')
      .withAnalysis(analysis)
      .withPractice(practice)
      .withAnalysedRecentOnly(analysis.analysedRecentOnly)
      .build();
  }

  private resolvePronunciation(scores?: readonly number[]): number | null {
    const valid = (scores ?? []).filter(
      (score) => Number.isFinite(score) && score >= 0 && score <= 100,
    );
    if (valid.length === 0) return null;
    const mean = valid.reduce((sum, score) => sum + score, 0) / valid.length;
    return Math.round(mean * 10) / 10;
  }
}

function savedCorrectionsOf(
  learnerTurns: readonly Pick<MessageRecord, 'id' | 'content'>[],
  mistakes: readonly MistakeRecord[],
): ReportCorrectionItem[] {
  const byMessage = new Map(learnerTurns.map((t) => [t.id, t.content]));
  return mistakes
    .filter((m) => m.dismissedAt === null)
    .map((m) => ({
      original: byMessage.get(m.messageId) ?? m.wrong,
      corrected: m.corrected,
      explanationVi: m.explanationVi,
      type: m.kind,
      category: m.category,
    }));
}
