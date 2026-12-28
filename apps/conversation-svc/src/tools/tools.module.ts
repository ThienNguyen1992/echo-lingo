import { Module } from '@nestjs/common';

import { ImagesModule } from '../images/images.module';
import { VideosModule } from '../videos/videos.module';

import { CONVERSATION_TOOLS } from './conversation-tool';
import { OfferVideoTool } from './offer-video.tool';
import { SaveForReviewTool } from './save-for-review.tool';
import { ShowImageTool } from './show-image.tool';
import { SuggestYoutubeVideoTool } from './suggest-youtube-video.tool';
import { ConversationToolRegistry } from './tool-registry';

/** The tools the partner may call in a reply; a new tool is one more class in this list. */
@Module({
  imports: [VideosModule, ImagesModule],
  providers: [
    OfferVideoTool,
    SuggestYoutubeVideoTool,
    ShowImageTool,
    SaveForReviewTool,
    {
      provide: CONVERSATION_TOOLS,
      inject: [OfferVideoTool, SuggestYoutubeVideoTool, ShowImageTool, SaveForReviewTool],
      useFactory: (...tools: unknown[]) => tools,
    },
    {
      provide: ConversationToolRegistry,
      inject: [CONVERSATION_TOOLS],
      useFactory: (tools: ConstructorParameters<typeof ConversationToolRegistry>[0]) =>
        new ConversationToolRegistry(tools),
    },
  ],
  exports: [ConversationToolRegistry],
})
export class ToolsModule {}
