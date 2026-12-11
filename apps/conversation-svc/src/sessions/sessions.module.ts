import { Module } from '@nestjs/common';

import { MessageAudioController } from './message-audio.controller';
import { MessageSpeechController } from './message-speech.controller';
import { SessionsController } from './sessions.controller';
import { SessionsService } from './sessions.service';

@Module({
  controllers: [SessionsController, MessageSpeechController, MessageAudioController],
  providers: [SessionsService],
  exports: [SessionsService],
})
export class SessionsModule {}
