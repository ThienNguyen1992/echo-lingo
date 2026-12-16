import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import { LlmProvider } from '../../llm/llm-provider';
import type { LlmRequest, LlmToolCall } from '../../llm/llm-provider';
import { ConversationModeRegistry } from '../../modes/mode.registry';
import { PromptBuilder } from '../../prompts/prompt-builder';
import { PromptBundle } from '../../prompts/prompt-bundle';
import { ConversationToolRegistry } from '../../tools/tool-registry';
import { NO_VIDEO_STATE } from '../../videos/video-state';
import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/**
 * Asks the partner for its reply with the session's frozen level and the mode's instructions,
 * passing each piece of text on as a `delta`. A failure before any text is thrown (the stream
 * ends with `error`); after some text it is kept in `context.failure` so the next step stores the
 * text as `stopped`. An abort ends the stream early the same way (FR-007, FR-008).
 *
 * Feature 006: the video tools are declared on the request. When the model calls one, the tool
 * runs (at most one round); `offer_video` ends the model's work, `suggest_youtube_video` shows the
 * cards (event `videos`) and then the model writes one line about the result on the same stream.
 */
@Injectable()
export class GenerateReplyStep extends TurnStep {
  readonly name = 'generate-reply';

  constructor(
    private readonly llm: LlmProvider,
    private readonly modes: ConversationModeRegistry,
    private readonly bundle: PromptBundle,
    private readonly tools: ConversationToolRegistry,
  ) {
    super();
  }

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    const request = this.request(context);
    try {
      const call = await this.relay(request, context);
      if (call) await this.toolRound(request, call, context);
    } catch (error) {
      if (context.signal.aborted) return next();
      if (!context.replyText.trim()) throw error;
      context.failure = error;
    }
    await next();
  }

  private request(context: TurnContext): LlmRequest {
    const { session } = context;
    const videoState = context.videoState ?? NO_VIDEO_STATE;
    const systemInstruction = PromptBuilder.standard(
      this.bundle,
      session.cefrLevel,
      this.modes.get(session.mode),
      { level: session.cefrLevel, topic: session.topicSnapshot, unusedWords: context.unusedWords },
      videoState,
    );
    return {
      purpose: 'reply',
      systemInstruction,
      history: [...context.history, { role: 'learner', text: context.input }],
      tools: this.tools.declarations(),
    };
  }

  /** Streams one model answer into the reply; returns the tool the model called, if any. */
  private async relay(request: LlmRequest, context: TurnContext): Promise<LlmToolCall | undefined> {
    let called: LlmToolCall | undefined;
    for await (const event of this.llm.streamChat(request, context.signal)) {
      if (context.signal.aborted) continue;
      if (event.type === 'tool_call') called ??= event.call;
      if (event.type !== 'text') continue;
      context.replyText += event.text;
      context.emit.delta(event.text);
    }
    return called;
  }

  private async toolRound(
    request: LlmRequest,
    call: LlmToolCall,
    context: TurnContext,
  ): Promise<void> {
    if (context.signal.aborted) return;
    const outcome = await this.tools.run(call, {
      userId: context.session.userId,
      level: context.session.cefrLevel,
      signal: context.signal,
      pendingOfferTopic: context.videoState?.pendingOffer ?? null,
    });
    if (outcome.offerTopic) context.offerTopic = outcome.offerTopic;
    if (outcome.videos?.length) this.showVideos(outcome.videos, context);
    if (!outcome.continueWithResult || context.signal.aborted) return;
    // The model sees the result and writes its line; a second call in that answer is not run.
    await this.relay({ ...request, toolResult: { call, result: outcome.result } }, context);
  }

  /** The cards go to the page now, before the model's line about them (contracts §3). */
  private showVideos(
    found: NonNullable<Awaited<ReturnType<ConversationToolRegistry['run']>>['videos']>,
    context: TurnContext,
  ): void {
    context.videos = found.map((video) => ({ id: randomUUID(), video }));
    context.emit.videos({
      cards: context.videos.map(({ id, video }) => ({
        id,
        videoId: video.videoId,
        title: video.title,
        channel: video.channel,
        durationSec: video.durationSec,
        thumbnailUrl: video.thumbnailUrl,
        hasCaptions: video.hasCaptions,
        followedUp: false,
      })),
    });
  }
}
