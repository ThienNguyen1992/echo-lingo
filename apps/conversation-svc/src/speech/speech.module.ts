import { Global, Module } from '@nestjs/common';

import { HttpSpeechClient } from './http-speech.client';
import { SpeechClient } from './speech-client';

/** Provides the `SpeechClient` port; tests replace it with `FakeSpeechClient`. */
@Global()
@Module({
  providers: [{ provide: SpeechClient, useClass: HttpSpeechClient }],
  exports: [SpeechClient],
})
export class SpeechModule {}
