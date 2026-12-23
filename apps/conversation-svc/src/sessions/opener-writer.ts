import type { SessionDetail } from '@echo-lingo/contracts';
import { Injectable, Logger } from '@nestjs/common';

import { FIRST_STEP } from '../images/image-step';
import { OpeningPictureFinder } from '../images/opening-picture';
import type { OpeningPicture } from '../images/opening-picture';
import type { LearnerProfile } from '../learners/learner-profile.client';
import { llmErrorCode } from '../llm/llm-error-code';
import { collectText, LlmError, LlmProvider } from '../llm/llm-provider';
import { Clock } from '../mc/clock';
import { MemoryRepository } from '../memory/memory.repository';
import type { FoundMemory } from '../memory/memory.repository';
import type { ConversationModeStrategy, ModeContext } from '../modes/conversation-mode.strategy';
import { MessageRepository } from '../persistence/message.repository';
import type { SessionRecord } from '../persistence/records';
import { PromptBuilder } from '../prompts/prompt-builder';
import { PromptBundle } from '../prompts/prompt-bundle';

import { toDetail } from './session-view';

/** FR-001: time the partner has to write the opener before the session starts without one. */
export const OPENER_BUDGET_MS = 15_000;

/**
 * Writes the partner's first message of a new session: finds what the mode opens with (a picture or a
 * memory), asks the model and stores the answer. `SessionStarter` decides what the session is about.
 */
@Injectable()
export class OpenerWriter {
  private readonly logger = new Logger(OpenerWriter.name);

  constructor(
    private readonly messages: MessageRepository,
    private readonly llm: LlmProvider,
    private readonly bundle: PromptBundle,
    private readonly pictures: OpeningPictureFinder,
    private readonly memories: MemoryRepository,
    private readonly clock: Clock,
  ) {}

  /** The new session with its opener; when the model fails, without one and with `openerError` (FR-001). */
  async write(
    session: SessionRecord,
    learner: LearnerProfile,
    strategy: ConversationModeStrategy,
  ): Promise<SessionDetail> {
    const opening = await this.openingPicture(session, strategy);
    const context = openerContext(session, strategy, opening);
    context.memories = await this.openingMemory(session.userId, learner, strategy);
    try {
      const text = await this.ask(session, strategy, context, opening);
      const opener = await this.messages.append(session.id, {
        author: 'partner',
        content: text,
        state: 'complete',
        imageStep: strategy.usesImageSteps ? 1 : null,
      });
      const images = opening
        ? new Map([[opener.id, await this.pictures.save(opener.id, opening)]])
        : undefined;
      return toDetail(session, this.clock.now(), { messages: [opener], images });
    } catch (error) {
      const code = llmErrorCode(error);
      this.logger.warn(`opener failed for session ${session.id}: ${code}`);
      return { ...toDetail(session, this.clock.now()), openerError: code };
    }
  }

  private async ask(
    session: SessionRecord,
    strategy: ConversationModeStrategy,
    context: ModeContext,
    opening: OpeningPicture | null,
  ): Promise<string> {
    const signal = AbortSignal.timeout(OPENER_BUDGET_MS);
    const { plan } = session;
    const text = await collectText(
      this.llm.streamChat(
        {
          purpose: 'opener',
          systemInstruction: PromptBuilder.standard(this.bundle, {
            mode: strategy,
            context,
            stage: plan ? { role: plan.partnerRole, stage: 'greeting' } : undefined,
          }),
          history: [],
          instruction: strategy.openingInstruction(context),
          ...(opening ? { pictures: opening.pictures } : {}),
        },
        signal,
      ),
    );
    if (signal.aborted || !text) throw new LlmError('unavailable', 'opener timed out or empty');
    return text;
  }

  /** Feature 007 (research R9): a mode that opens with a picture gets one the server chose. */
  private async openingPicture(
    { id, userId, imageTheme }: SessionRecord,
    strategy: ConversationModeStrategy,
  ): Promise<OpeningPicture | null> {
    if (!strategy.opensWithPicture || imageTheme === null || imageTheme === 'own') return null;
    return this.pictures.find(id, userId, imageTheme);
  }

  /** Feature 016 (FR-009): one memory to open with, a different one each time; none is today's opener. */
  private async openingMemory(
    userId: string,
    { memoryEnabled }: LearnerProfile,
    strategy: ConversationModeStrategy,
  ): Promise<FoundMemory[] | undefined> {
    // A mode that opens with a picture has its subject already.
    if (!memoryEnabled || !strategy.usesMemory || strategy.opensWithPicture) return undefined;
    try {
      const memory = await this.memories.longestUnused(userId);
      if (!memory) return undefined;
      await this.memories.markUsed(userId, [memory.id], this.clock.now());
      return [memory];
    } catch (error) {
      const reason = error instanceof Error ? error.name : typeof error;
      this.logger.warn(`no memory for the opener: ${reason}`);
      return undefined;
    }
  }
}

/** What the mode may use to write the opener: the level, the topic, and for a picture talk how it opens. */
function openerContext(
  session: SessionRecord,
  strategy: ConversationModeStrategy,
  opening: OpeningPicture | null,
): ModeContext {
  return {
    level: session.cefrLevel,
    topic: session.topicSnapshot,
    ...(strategy.opensWithPicture
      ? { opener: openerKind(session.imageTheme, opening), hasPicture: opening !== null }
      : {}),
    ...(strategy.usesImageSteps ? { imageStep: FIRST_STEP } : {}),
  };
}

/** How an Image talk opens: with the photo that was found, inviting the learner's own, or saying none was found. */
function openerKind(
  theme: SessionRecord['imageTheme'],
  opening: OpeningPicture | null,
): 'picture' | 'none' | 'own' {
  if (theme === 'own') return 'own';
  return opening ? 'picture' : 'none';
}
