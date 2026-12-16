import { VideoTopic } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import type { LlmToolDeclaration } from '../llm/llm-provider';

import { ConversationTool } from './conversation-tool';
import type { ToolOutcome } from './conversation-tool';

/**
 * `offer_video(topic)`: the partner asked in its reply whether the learner wants a video; this
 * only records the topic on the stored message. It searches nothing and ends the model's work
 * for the turn, so an offering reply starts as fast as any other (FR-003, FR-024).
 */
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

  execute(args: Record<string, unknown>): Promise<ToolOutcome> {
    const topic = VideoTopic.safeParse(args['topic']);
    if (!topic.success) {
      return Promise.resolve({ result: { status: 'invalid_topic' }, continueWithResult: false });
    }
    return Promise.resolve({
      result: { status: 'ok' },
      continueWithResult: false,
      offerTopic: topic.data,
    });
  }
}
