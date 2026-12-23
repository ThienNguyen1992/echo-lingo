import { CONVERSATION_ERROR_CODES, TURN_STREAM_EVENTS } from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Response } from 'express';

import { LLM_ERROR_MESSAGES, llmErrorCode } from '../llm/llm-error-code';
import type { SessionRecord } from '../persistence/records';
import { SessionsService } from '../sessions/sessions.service';
import { RepeatCounter } from '../speech/repeat-counter';

import { ActiveTurns } from './active-turns';
import { SseWriter } from './sse';
import { StageTimer } from './timing';
import {
  AUDIO_TURN_STEPS,
  FOLLOW_UP_STEPS,
  HOST_TURN_STEPS,
  IMAGE_TURN_STEPS,
  TURN_STEPS,
  TurnPipeline,
} from './turn-pipeline';
import { newTurnContext } from './turn-step';
import type { TurnAudio, TurnContext } from './turn-step';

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
    private readonly repeats: RepeatCounter,
    @Inject(TURN_STEPS) private readonly pipeline: TurnPipeline,
    @Inject(AUDIO_TURN_STEPS) private readonly audioPipeline: TurnPipeline,
    @Inject(IMAGE_TURN_STEPS) private readonly imagePipeline: TurnPipeline,
    @Inject(FOLLOW_UP_STEPS) private readonly followUpPipeline: TurnPipeline,
    @Inject(HOST_TURN_STEPS) private readonly hostPipeline: TurnPipeline,
  ) {}

  /** A typed turn: `POST /sessions/:id/turns`. */
  async run(userId: string, sessionId: string, body: unknown, res: Response): Promise<void> {
    const session = await this.openSession(userId, sessionId);
    this.repeats.reset(session.id); // a typed message ends a run of misses
    await this.stream(session, this.pipeline, res, { body });
  }

  /**
   * A spoken turn: `POST /sessions/:id/turns/audio`. The recording is recognised first; the rest
   * of the turn is the same as a typed one (research R3). Records `firstTokenMs` and `totalMs`.
   */
  async runAudio(
    userId: string,
    sessionId: string,
    audio: TurnAudio,
    voice: boolean,
    res: Response,
  ): Promise<void> {
    const session = await this.openSession(userId, sessionId);
    await this.stream(session, this.audioPipeline, res, { body: undefined, audio, voice });
  }

  /**
   * A turn with a photo: `POST /sessions/:id/turns/image` (feature 007, research R7). The photo is checked and
   * re-encoded before anything is stored; the rest is a typed turn. The slot is taken first, so a photo sent
   * while a reply runs is refused as `REPLY_IN_PROGRESS` without being decoded.
   */
  async runImage(
    userId: string,
    sessionId: string,
    photo: Uint8Array,
    body: unknown,
    res: Response,
  ): Promise<void> {
    const session = await this.openSession(userId, sessionId);
    this.repeats.reset(session.id);
    await this.stream(session, this.imagePipeline, res, { body, upload: photo });
  }

  /**
   * The follow-up question after a watched video: `POST /sessions/:id/video-follow-ups`. Same
   * stream as a turn without `accepted`; it takes the session's one reply slot (feature 006, R7).
   */
  async runFollowUp(
    userId: string,
    sessionId: string,
    body: unknown,
    res: Response,
  ): Promise<void> {
    const session = await this.openSession(userId, sessionId);
    await this.stream(session, this.followUpPipeline, res, { body });
  }

  /**
   * Feature 009: the host speaks when the learner stayed silent: `POST /sessions/:id/turns/host`. Same
   * stream as a turn without `accepted`; it takes the session's one reply slot, and the service's own
   * clock decides whether it is due (409 MC_NOT_DUE).
   */
  async runHost(userId: string, sessionId: string, body: unknown, res: Response): Promise<void> {
    const session = await this.openSession(userId, sessionId);
    await this.stream(session, this.hostPipeline, res, { body, hostTurn: true });
  }

  private async openSession(userId: string, sessionId: string): Promise<SessionRecord> {
    const session = await this.sessions.requireOwned(userId, sessionId);
    if (session.status === 'ended') {
      throw new ApiException(
        409,
        CONVERSATION_ERROR_CODES.SESSION_ENDED,
        'This conversation has ended',
      );
    }
    return session;
  }

  private async stream(
    session: SessionRecord,
    pipeline: TurnPipeline,
    res: Response,
    request: Pick<TurnContext, 'body'> &
      Partial<Pick<TurnContext, 'audio' | 'upload' | 'voice' | 'hostTurn'>>,
  ): Promise<void> {
    const controller = this.active.start(session.id);
    // The gateway closing the call (Stop, socket gone) stops the reply (FR-007).
    res.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });
    const sse = new SseWriter(res);
    const timer = new StageTimer();
    const context = newTurnContext({
      session,
      ...request,
      timer,
      signal: controller.signal,
      emit: {
        transcript: (text, durationMs) =>
          sse.send(TURN_STREAM_EVENTS.TRANSCRIPT, { text, durationMs }),
        accepted: (learnerMessage) => sse.send(TURN_STREAM_EVENTS.ACCEPTED, { learnerMessage }),
        delta: (text) => {
          timer.mark('firstTokenMs');
          sse.send(TURN_STREAM_EVENTS.DELTA, { text });
        },
        sentence: (index, text) => sse.send(TURN_STREAM_EVENTS.SENTENCE, { index, text }),
        audio: (speech) => sse.send(TURN_STREAM_EVENTS.AUDIO, speech),
        repeat: (notice) => sse.send(TURN_STREAM_EVENTS.REPEAT, notice),
        vocab: (words) => sse.send(TURN_STREAM_EVENTS.VOCAB, { words }),
        corrections: (event) => sse.send(TURN_STREAM_EVENTS.CORRECTIONS, event),
        videos: (event) => sse.send(TURN_STREAM_EVENTS.VIDEOS, event),
        images: (event) => sse.send(TURN_STREAM_EVENTS.IMAGES, event),
        mc: (event) => sse.send(TURN_STREAM_EVENTS.MC, event),
        done: (message, turnCount) => sse.send(TURN_STREAM_EVENTS.DONE, { message, turnCount }),
        ended: (event) => sse.send(TURN_STREAM_EVENTS.ENDED, event),
      },
    });
    try {
      await pipeline.run(context);
    } catch (error) {
      if (!sse.started) throw error;
      const code = llmErrorCode(error);
      this.logger.warn(`turn failed in session ${session.id}: ${code} (${String(error)})`);
      sse.send(TURN_STREAM_EVENTS.ERROR, { code, message: LLM_ERROR_MESSAGES[code] });
    } finally {
      // A turn with speech or memories reports where its time went (milliseconds only, FR-028, FR-029).
      timer.mark('totalMs');
      if (timer.has('sttMs') || timer.has('firstAudioMs') || timer.has('recallMs')) {
        this.logger.log(`turn timings ${timer.toLogLine()}`);
      }
      this.active.finish(session.id, controller);
      sse.end();
    }
  }
}
