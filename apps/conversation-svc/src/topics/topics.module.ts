import { Module } from '@nestjs/common';

import { PresetTopicSeeder } from './preset-topic.seeder';
import { TopicsController } from './topics.controller';
import { TopicsService } from './topics.service';

@Module({
  controllers: [TopicsController],
  providers: [TopicsService, PresetTopicSeeder],
  exports: [TopicsService],
})
export class TopicsModule {}
