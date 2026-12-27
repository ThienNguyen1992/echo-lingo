import { Module } from '@nestjs/common';

import { PronunciationModule } from '../pronunciation/pronunciation.module';

import { PracticeGenerator } from './practice-generator';
import { ReportWorker } from './report.worker';
import { SessionReportBuilder } from './session-report.builder';
import { SpokenTurnsChecker } from './spoken-turns.checker';
import { TranscriptAnalyzer } from './transcript-analyzer';

/** Feature 010 asynchronous session feedback pipeline: analysis, report builder, RabbitMQ worker. */
@Module({
  imports: [PronunciationModule],
  providers: [
    TranscriptAnalyzer,
    PracticeGenerator,
    SessionReportBuilder,
    SpokenTurnsChecker,
    ReportWorker,
  ],
  exports: [TranscriptAnalyzer, PracticeGenerator, SessionReportBuilder, ReportWorker],
})
export class ReportsModule {}
