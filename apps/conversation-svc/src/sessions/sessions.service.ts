import {
  createEnvelope,
  ERROR_CODES,
  ROUTING_KEYS,
  SESSION_PAGE_SIZE,
  Uuid,
} from '@echo-lingo/contracts';
import type {
  ConversationMode,
  SessionDetail,
  SessionPage,
  SessionSummary,
} from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { Injectable, Logger } from '@nestjs/common';

import { OutboxRelay } from '../events/outbox-relay';
import { LearnerProfileClient } from '../learners/learner-profile.client';
import { llmErrorCode } from '../llm/llm-error-code';
import { collectText, LlmError, LlmProvider } from '../llm/llm-provider';
import { ConversationModeRegistry } from '../modes/mode.registry';
import { MessageRepository } from '../persistence/message.repository';
import type { SessionRecord } from '../persistence/records';
import { SessionRepository } from '../persistence/session.repository';
import { PromptBuilder } from '../prompts/prompt-builder';
import { PromptBundle } from '../prompts/prompt-bundle';

import { toDetail, toSummary } from './session-view';

/** FR-001: time the partner has to write the opener before the session starts without one. */
export const OPENER_BUDGET_MS = 15_000;

/** Starting and reading conversations (contracts/conversation-api.md "REST"). */
@Injectable()
export class SessionsService {
  private readonly logger = new Logger(SessionsService.name);

  constructor(
    private readonly sessions: SessionRepository,
    private readonly messages: MessageRepository,
    private readonly modes: ConversationModeRegistry,
    private readonly learners: LearnerProfileClient,
    private readonly bundle: PromptBundle,
    private readonly llm: LlmProvider,
    private readonly relay: OutboxRelay,
  ) {}

  /**
   * Freezes the learner's level and the prompt version on the session, then asks the partner
   * for the opener (Message seq 1). If the model fails, the session still starts and the
   * answer carries `openerError`; the learner can write first.
   */
  async create(userId: string, mode: ConversationMode): Promise<SessionDetail> {
    const strategy = this.modes.get(mode);
    const level = await this.learners.level(userId);
    const session = await this.sessions.create({
      userId,
      mode,
      cefrLevel: level,
      promptVersion: this.bundle.versionFor(mode),
    });
    const context = { level };
    const signal = AbortSignal.timeout(OPENER_BUDGET_MS);
    try {
      const text = await collectText(
        this.llm.streamChat(
          {
            purpose: 'opener',
            systemInstruction: PromptBuilder.standard(this.bundle, level, strategy, context),
            history: [],
            instruction: strategy.openingInstruction(context),
          },
          signal,
        ),
      );
      if (signal.aborted || !text) throw new LlmError('unavailable', 'opener timed out or empty');
      const opener = await this.messages.append(session.id, {
        author: 'partner',
        content: text,
        state: 'complete',
      });
      return toDetail(session, [opener]);
    } catch (error) {
      const code = llmErrorCode(error);
      this.logger.warn(`opener failed for session ${session.id}: ${code}`);
      return { ...toDetail(session, []), openerError: code };
    }
  }

  /** The learner's own conversations, newest first, 20 per page (FR-019). */
  async list(userId: string, page: number): Promise<SessionPage> {
    const { items, total } = await this.sessions.listOwned(userId, {
      skip: (page - 1) * SESSION_PAGE_SIZE,
      take: SESSION_PAGE_SIZE,
    });
    return { items: items.map(toSummary), page, pageSize: SESSION_PAGE_SIZE, total };
  }

  async get(userId: string, id: string): Promise<SessionDetail> {
    const session = await this.requireOwned(userId, id);
    return toDetail(session, await this.messages.listBySession(session.id));
  }

  /**
   * Ends the learner's session once (FR-018): status, end time and duration are saved together
   * with the `session.ended` event (Transactional Outbox, R10), then the relay is kicked. Ending
   * an ended session returns the same summary and writes no second event.
   */
  async end(userId: string, id: string, requestId?: string): Promise<SessionSummary> {
    await this.requireOwned(userId, id);
    const endedAt = new Date();
    const result = await this.sessions.end(id, userId, endedAt, (session) => {
      const envelope = createEnvelope(
        ROUTING_KEYS.SESSION_ENDED,
        {
          userId: session.userId,
          sessionId: session.id,
          mode: session.mode,
          durationSec: session.durationSec ?? 0,
          turnCount: session.turnCount,
        },
        { requestId, occurredAt: endedAt },
      );
      return { eventId: envelope.eventId, type: envelope.type, envelope };
    });
    if (!result) throw new ApiException(404, ERROR_CODES.NOT_FOUND, 'Conversation not found');
    if (result.ended) void this.relay.kick();
    return toSummary(result.session);
  }

  /** The learner's own session; a missing, foreign or malformed id is the same 404 (FR-024). */
  async requireOwned(userId: string, id: string): Promise<SessionRecord> {
    const session = Uuid.safeParse(id).success ? await this.sessions.findOwned(id, userId) : null;
    if (!session) throw new ApiException(404, ERROR_CODES.NOT_FOUND, 'Conversation not found');
    return session;
  }
}
