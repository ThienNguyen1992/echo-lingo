import { VIDEO_LIMITS } from '@echo-lingo/contracts';
import type { ImageStep } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import { llmErrorCode } from '../../llm/llm-error-code';
import { LlmError } from '../../llm/llm-provider';
import { MessageImageRepository } from '../../persistence/message-image.repository';
import { MessageVideoRepository } from '../../persistence/message-video.repository';
import { MessageRepository } from '../../persistence/message.repository';
import type {
  MessageImageRecord,
  MessageRecord,
  MessageVideoRecord,
} from '../../persistence/records';
import { SessionRepository } from '../../persistence/session.repository';
import { toMessage } from '../../sessions/session-view';
import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/**
 * Stores the reply (data-model.md Message.state): `complete` adds one to Session.turn_count; a
 * reply cut short by an abort (`CANCELLED`) or by a model failure (its LLM code) is kept as
 * `stopped` when it has any text, and counts no turn. Either way the stream gets `done`; after a
 * failure the error is rethrown so the stream then ends with `error`.
 */
@Injectable()
export class PersistPartnerMessageStep extends TurnStep {
  readonly name = 'persist-partner-message';

  constructor(
    private readonly messages: MessageRepository,
    private readonly sessions: SessionRepository,
    private readonly videoCards: MessageVideoRepository,
    private readonly imageCards: MessageImageRepository,
  ) {
    super();
  }

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    const content = context.replyText.trim();
    const { failure } = context;
    const stopped = context.signal.aborted || failure !== undefined;
    if (context.signal.aborted && !content) return next();
    if (!content) throw new LlmError('unavailable', 'the model returned no text');
    context.partnerMessage = await this.store(context, content, stopped);
    const cards = stopped ? [] : await this.saveVideos(context);
    const pictures = stopped ? [] : await this.saveImages(context);
    if (!stopped && answersLearner(context))
      context.turnCount = await this.sessions.incrementTurnCount(context.session.id);
    context.emit.done(
      toMessage(context.partnerMessage, new Date(), [], cards, pictures),
      context.turnCount,
    );
    if (failure !== undefined) throw failure;
    await next();
  }

  private store(context: TurnContext, content: string, stopped: boolean): Promise<MessageRecord> {
    const { failure } = context;
    return this.messages.append(context.session.id, {
      author: 'partner',
      content,
      state: stopped ? 'stopped' : 'complete',
      errorCode: failure !== undefined ? llmErrorCode(failure) : stopped ? 'CANCELLED' : null,
      // Feature 006: a stopped or failed reply keeps neither the offer nor the cards.
      videoOfferTopic: stopped ? null : (context.offerTopic ?? null),
      imageStep: stopped ? null : stepOf(context),
    });
  }

  /** Feature 007: the photos shown in this reply, saved under it with the ids the page already has. */
  private saveImages(context: TurnContext): Promise<MessageImageRecord[]> {
    const messageId = context.partnerMessage?.id;
    if (!messageId || !context.images?.length) return Promise.resolve([]);
    return this.imageCards.saveAll(
      context.images.map(({ id, subject, photo }, position) => ({
        kind: 'stock' as const,
        id,
        messageId,
        position,
        provider: photo.provider,
        providerImageId: photo.imageId,
        url: photo.url,
        thumbUrl: photo.thumbUrl,
        width: photo.width,
        height: photo.height,
        alt: photo.alt,
        photographer: photo.photographer,
        photographerUrl: photo.photographerUrl,
        pageUrl: photo.pageUrl,
        subject,
        reportUrl: photo.reportUrl ?? null,
      })),
    );
  }

  /** The cards shown in this reply, saved under it with the ids the page already has. */
  private saveVideos(context: TurnContext): Promise<MessageVideoRecord[]> {
    const messageId = context.partnerMessage?.id;
    if (!messageId || !context.videos?.length) return Promise.resolve([]);
    return this.videoCards.saveAll(
      context.videos.map(({ id, video }, position) => ({
        id,
        messageId,
        position,
        videoId: video.videoId,
        // Cut to the column sizes: a card is never lost to text that is too long (FR-026).
        title: video.title.slice(0, VIDEO_LIMITS.TITLE_MAX),
        channel: video.channel.slice(0, VIDEO_LIMITS.CHANNEL_MAX),
        durationSec: video.durationSec,
        thumbnailUrl: video.thumbnailUrl,
        hasCaptions: video.hasCaptions,
        description: video.description.slice(0, VIDEO_LIMITS.DESCRIPTION_MAX),
      })),
    );
  }
}

/**
 * Feature 007: the Image talk step saved on a reply. A reply that shows a new picture is step 1 again
 * (research R8); a mode without steps saves none.
 */
function stepOf(context: TurnContext): ImageStep | null {
  if (!context.imageStep) return null;
  return context.images?.length ? 1 : context.imageStep.step;
}

/** A follow-up after a video, or a host turn, answers no learner message, so it adds no turn. */
function answersLearner(context: TurnContext): boolean {
  return !context.followUp && !context.hostTurn;
}
