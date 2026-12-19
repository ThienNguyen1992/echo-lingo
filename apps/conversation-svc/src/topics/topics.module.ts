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
  exports: [TopicsService],
})
export class TopicsModule {}
