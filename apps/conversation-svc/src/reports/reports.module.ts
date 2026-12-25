import { Module } from '@nestjs/common';

import { PracticeGenerator } from './practice-generator';
import { ReportWorker } from './report.worker';
import { SessionReportBuilder } from './session-report.builder';
import { TranscriptAnalyzer } from './transcript-analyzer';

/** Feature 010 asynchronous session feedback pipeline: analysis, report builder, RabbitMQ worker. */
@Module({
  providers: [TranscriptAnalyzer, PracticeGenerator, SessionReportBuilder, ReportWorker],
  exports: [TranscriptAnalyzer, PracticeGenerator, SessionReportBuilder, ReportWorker],
})
export class ReportsModule {}
