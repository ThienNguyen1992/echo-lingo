import { VideoTopic } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import type { LlmToolDeclaration } from '../llm/llm-provider';

import { ConversationTool } from './conversation-tool';
import type { ToolContext, ToolOutcome } from './conversation-tool';
import { SuggestYoutubeVideoTool } from './suggest-youtube-video.tool';

/**
 * `offer_video(topic)`: the partner asked in its reply whether the learner wants a video; this
 * only records the topic on the stored message. It searches nothing and ends the model's work
 * for the turn, so an offering reply starts as fast as any other (FR-003, FR-024).
 *
 * Small local models (qwen2.5) call this again instead of `suggest_youtube_video` after a yes: the very
 * topic that waits for an answer, offered to a learner who agreed, shows the videos.
 */
/** A plain yes with no "no" in it; anything unsure only records the offer again. */
function agreed(answer: string): boolean {
  return (
    /^\W*(yes|yeah|yep|sure|ok|okay|of course|please|definitely|let.?s|why not|i.?d love)\b/i.test(
      answer,
    ) && !/\b(no|not|don.?t|later)\b/i.test(answer.replace(/why not/i, ''))
  );
}

@Injectable()
export class OfferVideoTool extends ConversationTool {
  readonly declaration: LlmToolDeclaration = {
    name: 'offer_video',
    description:
      'Call this in the same reply in which you ask the learner whether they want to watch a short ' +
      'video, right after writing the question. It does not search. Never call it without asking.',
    parameters: {
      topic: 'What the video would be about, in plain English words (at most 120 characters)',
    },
  };

  constructor(private readonly suggest: SuggestYoutubeVideoTool) {
    super();
  }

  execute(args: Record<string, unknown>, context: ToolContext): Promise<ToolOutcome> {
    const topic = VideoTopic.safeParse(args['topic']);
    if (!topic.success) {
      return Promise.resolve({ result: { status: 'invalid_topic' }, continueWithResult: false });
    }
    const pending = context.pendingOfferTopic?.toLowerCase();
    if (topic.data.toLowerCase() === pending && agreed(context.learnerText ?? '')) {
      return this.suggest.execute({}, context);
    }
    return Promise.resolve({
      result: { status: 'ok' },
      continueWithResult: false,
      offerTopic: topic.data,
    });
  }
}
