import { Module } from '@nestjs/common';

import { ImagesModule } from '../images/images.module';
import { McModule } from '../mc/mc.module';
import { TopicsModule } from '../topics/topics.module';

import { MessageAudioController } from './message-audio.controller';
import { MessageSpeechController } from './message-speech.controller';
import { MistakesController } from './mistakes.controller';
import { MistakesService } from './mistakes.service';
import { SessionReportsService } from './session-reports.service';
import { SessionStarter } from './session-starter.service';
import { SessionsController } from './sessions.controller';
import { SessionsService } from './sessions.service';

@Module({
  imports: [TopicsModule, ImagesModule, McModule],
  controllers: [
    SessionsController,
    MistakesController,
    MessageSpeechController,
    MessageAudioController,
  ],
  providers: [SessionsService, SessionStarter, SessionReportsService, MistakesService],
  exports: [SessionsService, SessionStarter],
})
export class SessionsModule {}
