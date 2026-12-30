import { Module } from '@nestjs/common';

import { ImagesModule } from '../images/images.module';
import { McModule } from '../mc/mc.module';
import { TopicsModule } from '../topics/topics.module';

import { MessageAudioController } from './message-audio.controller';
import { MessagePlaybackService } from './message-playback.service';
import { MessageSpeechController } from './message-speech.controller';
import { MistakesController } from './mistakes.controller';
import { MistakesService } from './mistakes.service';
import { OpenerWriter } from './opener-writer';
import { ReplyHintService } from './reply-hint.service';
import { SessionReportsService } from './session-reports.service';
import { SessionStarter } from './session-starter.service';
import { SessionsController } from './sessions.controller';
import { SessionsService } from './sessions.service';
import { WordMeaningController } from './word-meaning.controller';
import { WordMeaningService } from './word-meaning.service';

@Module({
  imports: [TopicsModule, ImagesModule, McModule],
  controllers: [
    SessionsController,
    MistakesController,
    MessageSpeechController,
    MessageAudioController,
    WordMeaningController,
  ],
  providers: [
    SessionsService,
    SessionStarter,
    OpenerWriter,
    ReplyHintService,
    SessionReportsService,
    MistakesService,
    MessagePlaybackService,
    WordMeaningService,
  ],
  exports: [SessionsService, SessionStarter],
})
export class SessionsModule {}
