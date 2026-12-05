import { Global, Module } from '@nestjs/common';

import { FreeTalkMode } from './free-talk.mode';
import { ConversationModeRegistry, MODE_STRATEGIES } from './mode.registry';

/** Registers every mode strategy; later features add their mode class to `inject` and the list. */
@Global()
@Module({
  providers: [
    FreeTalkMode,
    {
      provide: MODE_STRATEGIES,
      inject: [FreeTalkMode],
      useFactory: (...strategies: FreeTalkMode[]) => strategies,
    },
    ConversationModeRegistry,
  ],
  exports: [ConversationModeRegistry],
})
export class ModesModule {}
