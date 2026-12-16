import { Module } from '@nestjs/common';

import { TopicsModule } from '../topics/topics.module';

import { MessageAudioController } from './message-audio.controller';
import { MessageSpeechController } from './message-speech.controller';
import { MistakesController } from './mistakes.controller';
import { MistakesService } from './mistakes.service';
import { SessionsController } from './sessions.controller';
import { SessionsService } from './sessions.service';

@Module({
  imports: [TopicsModule],
  controllers: [
    SessionsController,
    MistakesController,
    MessageSpeechController,
    MessageAudioController,
  ],
  providers: [SessionsService, MistakesService],
  exports: [SessionsService],
})
export class SessionsModule {}
