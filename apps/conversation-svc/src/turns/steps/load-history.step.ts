import { APP_CONFIG } from '@echo-lingo/nest-common';
import { Inject, Injectable } from '@nestjs/common';

import type { ConversationConfig } from '../../config/env.schema';
import { buildImageState } from '../../images/image-state';
import { nextImageStep } from '../../images/image-step';
import { ConversationModeRegistry } from '../../modes/mode.registry';
import { MessageImageRepository } from '../../persistence/message-image.repository';
import { MessageVideoRepository } from '../../persistence/message-video.repository';
import { MessageRepository } from '../../persistence/message.repository';
import type { MessageRecord } from '../../persistence/records';
import { buildVideoState, NO_VIDEO_STATE } from '../../videos/video-state';
import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/** FR-004: the last `LLM_HISTORY_TURNS` turns (learner + partner messages) as context. */
@Injectable()
export class LoadHistoryStep extends TurnStep {
  readonly name = 'load-history';

  constructor(
    private readonly messages: MessageRepository,
    private readonly videoCards: MessageVideoRepository,
    private readonly imageCards: MessageImageRepository,
    private readonly modes: ConversationModeRegistry,
    @Inject(APP_CONFIG) private readonly config: Pick<ConversationConfig, 'LLM_HISTORY_TURNS'>,
  ) {
    super();
  }

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    const recent = await this.messages.recent(
      context.session.id,
      this.config.LLM_HISTORY_TURNS * 2,
    );
    context.history = recent
      .filter((message) => message.state !== 'failed' && message.content.length > 0)
      .map((message) => ({ role: message.author, text: message.content }));
    context.videoState = await this.videoStateOf(recent);
    // Feature 007: one read of the saved pictures of the recent partner messages (FR-003, R5).
    const cards = await this.imageCards.cardsOfMessages(recent.map((m) => m.id));
    context.imageState = buildImageState(recent, cards);
    if (this.modes.get(context.session.mode).usesImageSteps) {
      const history = recent.map((m) => ({ ...m, hasPicture: (cards.get(m.id) ?? []).length > 0 }));
      context.imageStep = nextImageStep(history, context.advanceStep === true);
    }
    await next();
  }

  /**
   * Feature 006 (research R3): the offer state comes from the stored messages. The cards are read
   * only when an offer is among them, so a turn without one costs no extra query (FR-024).
   */
  private async videoStateOf(recent: MessageRecord[]) {
    if (!recent.some((message) => message.videoOfferTopic !== null)) return NO_VIDEO_STATE;
    const partnerIds = recent.filter((m) => m.author === 'partner').map((m) => m.id);
    const withCards = new Set((await this.videoCards.cardsOfMessages(partnerIds)).keys());
    return buildVideoState(recent, withCards);
  }
}
