import { CONVERSATION_ERROR_CODES, TURN_STREAM_EVENTS } from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Response } from 'express';

import { LLM_ERROR_MESSAGES, llmErrorCode } from '../llm/llm-error-code';
import { SessionsService } from '../sessions/sessions.service';

import { ActiveTurns } from './active-turns';
import { SseWriter } from './sse';
import { TURN_STEPS, TurnPipeline } from './turn-pipeline';
import { newTurnContext } from './turn-step';

/**
 * One learner turn as an SSE stream (contracts/conversation-api.md "Internal"). Checks that come
 * before the stream (404, 409 ended / in progress, 400) are thrown as JSON errors; a failure
 * after the stream opened ends it with an `error` event, and the learner message stays stored.
 */
@Injectable()
export class TurnsService {
  private readonly logger = new Logger(TurnsService.name);

  constructor(
    private readonly sessions: SessionsService,
    private readonly active: ActiveTurns,
    @Inject(TURN_STEPS) private readonly pipeline: TurnPipeline,
  ) {}

  async run(userId: string, sessionId: string, body: unknown, res: Response): Promise<void> {
    const session = await this.sessions.requireOwned(userId, sessionId);
    if (session.status === 'ended') {
      throw new ApiException(
        409,
        CONVERSATION_ERROR_CODES.SESSION_ENDED,
        'This conversation has ended',
      );
    }
    const controller = this.active.start(session.id);
    // The gateway closing the call (Stop, socket gone) stops the reply (FR-007).
    res.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });
    const sse = new SseWriter(res);
    const context = newTurnContext({
      session,
      body,
      signal: controller.signal,
      emit: {
        accepted: (learnerMessage) => sse.send(TURN_STREAM_EVENTS.ACCEPTED, { learnerMessage }),
        delta: (text) => sse.send(TURN_STREAM_EVENTS.DELTA, { text }),
        done: (message, turnCount) => sse.send(TURN_STREAM_EVENTS.DONE, { message, turnCount }),
      },
    });
    try {
      await this.pipeline.run(context);
    } catch (error) {
      if (!sse.started) throw error;
      const code = llmErrorCode(error);
      this.logger.warn(`turn failed in session ${session.id}: ${code} (${String(error)})`);
      sse.send(TURN_STREAM_EVENTS.ERROR, { code, message: LLM_ERROR_MESSAGES[code] });
    } finally {
      this.active.finish(session.id, controller);
      sse.end();
    }
  }
}
