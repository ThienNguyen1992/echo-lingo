import { Global, Module } from '@nestjs/common';

import { ConversationModeStrategy } from './conversation-mode.strategy';
import { FreeTalkMode } from './free-talk.mode';
import { ImageTalkMode } from './image-talk.mode';
import { LibraryTopicMode } from './library-topic.mode';
import { ConversationModeRegistry, MODE_STRATEGIES } from './mode.registry';
import { OwnTopicMode } from './own-topic.mode';

/** Registers every mode strategy; later features add their mode class to `inject` and the list. */
@Global()
@Module({
  providers: [
    FreeTalkMode,
    LibraryTopicMode,
    OwnTopicMode,
    ImageTalkMode,
    {
      provide: MODE_STRATEGIES,
      inject: [FreeTalkMode, LibraryTopicMode, OwnTopicMode, ImageTalkMode],
      useFactory: (...strategies: ConversationModeStrategy[]) => strategies,
    },
    ConversationModeRegistry,
  ],
  exports: [ConversationModeRegistry],
})
export class ModesModule {}
