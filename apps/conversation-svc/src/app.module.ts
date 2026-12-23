import { join } from 'node:path';

import { CommonModule, readPackageVersion } from '@echo-lingo/nest-common';
import { Module } from '@nestjs/common';

import { conversationEnvSchema } from './config/env.schema';
import { CorrectionsModule } from './corrections/corrections.module';
import { EventsModule } from './events/events.module';
import { healthIndicators } from './health/health.config';
import { LearnersModule } from './learners/learners.module';
import { LlmModule } from './llm/llm.module';
import { MemoryModule } from './memory/memory.module';
import { ModesModule } from './modes/modes.module';
import { PersistenceModule } from './persistence/persistence.module';
import { PromptsModule } from './prompts/prompts.module';
import { RecordingsModule } from './recordings/recordings.module';
import { ReportsModule } from './reports/reports.module';
import { SessionsModule } from './sessions/sessions.module';
import { SpeechModule } from './speech/speech.module';
import { TopicsModule } from './topics/topics.module';
import { TurnsModule } from './turns/turns.module';
import { WeaknessesModule } from './weaknesses/weaknesses.module';

export const SERVICE_NAME = 'conversation-svc';
export const DEFAULT_PORT = 4002;

@Module({
  imports: [
    CommonModule.forRoot({
      service: SERVICE_NAME,
      version: readPackageVersion(join(__dirname, '..')),
      envSchema: conversationEnvSchema,
      healthIndicators,
    }),
    PersistenceModule,
    EventsModule,
    LlmModule,
    SpeechModule,
    RecordingsModule,
    LearnersModule,
    ModesModule,
    PromptsModule,
    CorrectionsModule,
    TopicsModule,
    ReportsModule,
    SessionsModule,
    WeaknessesModule,
    MemoryModule,
    TurnsModule,
  ],
})
export class AppModule {}
