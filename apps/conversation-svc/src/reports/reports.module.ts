import { Module } from '@nestjs/common';

import { ReportWorker } from './report.worker';
import { SessionReportBuilder } from './session-report.builder';
import { TranscriptAnalyzer } from './transcript-analyzer';

/** Feature 010 asynchronous session feedback pipeline: analysis, report builder, RabbitMQ worker. */
@Module({
  providers: [TranscriptAnalyzer, SessionReportBuilder, ReportWorker],
  exports: [TranscriptAnalyzer, SessionReportBuilder, ReportWorker],
})
export class ReportsModule {}
