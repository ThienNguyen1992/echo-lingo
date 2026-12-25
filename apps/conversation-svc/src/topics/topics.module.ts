import { Module } from '@nestjs/common';

import { DocumentsModule } from '../documents/documents.module';

import { DraftFingerprint } from './draft-fingerprint';
import { GenerationLimit } from './generation-limit';
import { PresetTopicSeeder } from './preset-topic.seeder';
import { TopicGenerator } from './topic-generator';
import { TopicsController } from './topics.controller';
import { TopicsService } from './topics.service';

@Module({
  imports: [DocumentsModule],
  controllers: [TopicsController],
  providers: [TopicsService, PresetTopicSeeder, TopicGenerator, DraftFingerprint, GenerationLimit],
  // Feature 014 makes a topic from the learner's weak points with the same generator and daily limit.
  exports: [TopicsService, TopicGenerator, GenerationLimit],
})
export class TopicsModule {}
