import { Module } from '@nestjs/common';

import { MessageSpeechController } from './message-speech.controller';
import { SessionsController } from './sessions.controller';
import { SessionsService } from './sessions.service';

@Module({
  controllers: [SessionsController, MessageSpeechController],
  providers: [SessionsService],
  exports: [SessionsService],
})
export class SessionsModule {}
