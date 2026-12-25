import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

import {
  ERROR_CODES,
  ErrorResponse,
  REQUEST_ID_HEADER,
  SERVER_EVENTS,
  SessionDetail,
  SessionSummary,
  USER_ID_HEADER,
} from '@echo-lingo/contracts';
import type {
  McStateEvent,
  ServerEvent,
  ServerPayload,
  TurnStreamEvent,
} from '@echo-lingo/contracts';
import { APP_CONFIG, HTTP_CLIENT } from '@echo-lingo/nest-common';
import type { HttpClient } from '@echo-lingo/nest-common';
import { Inject, Injectable, Logger } from '@nestjs/common';

import type { GatewayConfig } from '../config/env.schema';

import { audioForm } from './audio-turn';
import type { AudioTurn } from './audio-turn';
import { imageForm } from './image-upload';
import type { ImageTurn } from './image-upload';
import { readTurnStream } from './sse-reader';

/** Longest a reply may take end to end before the room is told it timed out. */
export const TURN_TIMEOUT_MS = 120_000;
/** After a Stop: how often and how many times to look for the stored stopped reply. */
const STOP_POLL_MS = 100;
const STOP_POLLS = 4;

type ReplyDone = ServerPayload<typeof SERVER_EVENTS.REPLY_DONE>;

interface RunningTurn {
  controller: AbortController;
  /** The socket that sent the message: when it goes away the reply is stopped. */
  socketId: string;
  /** `seq` of the learner message, once conversation-svc stored it. */
  learnerSeq?: number;
  /** Settles when the relay of this turn is over. */
  ended: Promise<void>;
}

/** Sends a server event to the room of the session or to the sender alone. */
export type Emit = <E extends ServerEvent>(event: E, payload: ServerPayload<E>) => void;

export type TurnInput =
  /** `advanceStep` (feature 007): the learner pressed "Sang bước tiếp" in an Image talk. */
  | { kind: 'text'; text: string; voice?: boolean; advanceStep?: boolean }
  | { kind: 'audio'; audio: AudioTurn['audio']; mime: string; voice?: boolean }
  /** Feature 007: the learner added a photo of their own (at most 5 MB, checked by the gateway). */
  | ({ kind: 'image' } & Omit<ImageTurn, 'sessionId'>)
  /** Feature 006: the learner watched a video; the partner asks its follow-up question. */
  | { kind: 'video-watched'; messageId: string; videoId: string; voice?: boolean }
  /** Feature 009: the learner stayed silent; the host speaks (the service decides if it is due). */
  | { kind: 'host'; voice?: boolean };

export interface TurnTarget {
  userId: string;
  socketId: string;
  sessionId: string;
  /** What the learner sent: typed text, or a recording (feature 004). */
  input: TurnInput;
  /** Every socket that joined the session (all the learner's tabs). */
  toRoom: Emit;
  /** The socket that sent the message (refusals before anything was stored). */
  toSender: Emit;
}

/**
 * Relays one learner turn (typed or spoken) to conversation-svc's internal SSE endpoint and its events to the
 * session room (research R1/R12): one call per session at a time, `x-user-id` from the verified
 * token, a fresh `x-request-id`, 120 s budget. Stopping a reply = aborting this call.
 */
@Injectable()
export class TurnRelay {
  private readonly logger = new Logger(TurnRelay.name);
  private readonly running = new Map<string, RunningTurn>();

  constructor(
    @Inject(APP_CONFIG) private readonly config: Pick<GatewayConfig, 'CONVERSATION_SVC_URL'>,
    @Inject(HTTP_CLIENT) private readonly http: HttpClient,
  ) {}

  /** Owner check for `session:join`: undefined when the learner owns the session, else a code. */
  async refuseJoin(userId: string, sessionId: string): Promise<string | undefined> {
    try {
      const res = await this.http.send({
        method: 'GET',
        url: this.url(`/sessions/${sessionId}`),
        headers: { [USER_ID_HEADER]: userId },
      });
      if (res.ok) return undefined;
      return res.status === 404 ? ERROR_CODES.NOT_FOUND : ERROR_CODES.UPSTREAM_UNAVAILABLE;
    } catch {
      return ERROR_CODES.UPSTREAM_UNAVAILABLE;
    }
  }

  /**
   * Feature 009: the plan of the learner's session, as the page needs it (on joining, after a skip), or
   * undefined for a session without one or when it cannot be read.
   */
  async planOf(userId: string, sessionId: string): Promise<McStateEvent | undefined> {
    const session = await this.detail(userId, sessionId);
    if (!session?.plan) return undefined;
    return { sessionId, plan: session.plan, serverNow: new Date().toISOString() };
  }

  /** Feature 009: the learner pressed "Bỏ qua khởi động". Undefined when done, else the error code. */
  async skipWarmup(userId: string, sessionId: string): Promise<string | undefined> {
    try {
      const res = await this.http.send({
        method: 'POST',
        url: this.url(`/sessions/${sessionId}/mc/skip-warmup`),
        headers: { [USER_ID_HEADER]: userId, [REQUEST_ID_HEADER]: randomUUID() },
      });
      if (res.ok) return undefined;
      const error = ErrorResponse.safeParse(await res.json().catch(() => undefined));
      return error.success ? error.data.code : ERROR_CODES.UPSTREAM_UNAVAILABLE;
    } catch {
      return ERROR_CODES.UPSTREAM_UNAVAILABLE;
    }
  }

  isRunning(sessionId: string): boolean {
    return this.running.has(sessionId);
  }

  /** The session whose reply this socket started and is still running, if any. */
  runningFor(socketId: string): string | undefined {
    for (const [sessionId, turn] of this.running) if (turn.socketId === socketId) return sessionId;
    return undefined;
  }

  /**
   * Stop (research R2): aborts the running call, then reads the session once conversation-svc
   * has stored the partial reply, so the room's `reply:done { state: 'stopped' }` carries the
   * stored message (null when the reply had no text yet). Undefined when no reply runs.
   */
  async cancel(userId: string, sessionId: string): Promise<ReplyDone | undefined> {
    const turn = this.running.get(sessionId);
    if (!turn) return undefined;
    turn.controller.abort();
    await turn.ended;
    return this.stoppedReply(userId, sessionId, turn.learnerSeq);
  }

  /**
   * End (FR-018): stops a running reply first (its `reply:done` goes to the room through
   * `toRoom`), then asks conversation-svc to end the session. The summary, or the error code.
   */
  async endSession(
    userId: string,
    sessionId: string,
    toRoom: Emit,
  ): Promise<SessionSummary | { code: string }> {
    const stopped = await this.cancel(userId, sessionId);
    if (stopped) toRoom(SERVER_EVENTS.REPLY_DONE, stopped);
    try {
      const res = await this.http.send({
        method: 'POST',
        url: this.url(`/sessions/${sessionId}/end`),
        headers: { [USER_ID_HEADER]: userId, [REQUEST_ID_HEADER]: randomUUID() },
      });
      const body: unknown = await res.json().catch(() => undefined);
      const summary = SessionSummary.safeParse(res.ok ? body : undefined);
      if (summary.success) return summary.data;
      const error = ErrorResponse.safeParse(body);
      return { code: error.success ? error.data.code : ERROR_CODES.UPSTREAM_UNAVAILABLE };
    } catch {
      return { code: ERROR_CODES.UPSTREAM_UNAVAILABLE };
    }
  }

  async relay(target: TurnTarget): Promise<void> {
    const { sessionId, socketId, toRoom, toSender } = target;
    const controller = new AbortController();
    let markEnded: () => void = () => undefined;
    const turn: RunningTurn = {
      controller,
      socketId,
      ended: new Promise<void>((resolve) => (markEnded = resolve)),
    };
    this.running.set(sessionId, turn);
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(TURN_TIMEOUT_MS)]);
    let streaming = false;
    try {
      const body = await this.open(target, signal);
      if (!body) return;
      streaming = true;
      const finished = await this.forward(turn, sessionId, body, toRoom);
      if (!finished && !controller.signal.aborted) {
        sendError(toRoom, sessionId, ERROR_CODES.UPSTREAM_UNAVAILABLE, 'The reply was interrupted');
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      this.logger.warn(`turn relay failed for session ${sessionId}: ${String(error)}`);
      if (signal.aborted) {
        sendError(toRoom, sessionId, ERROR_CODES.UPSTREAM_TIMEOUT, 'The reply took too long');
      } else {
        const emit = streaming ? toRoom : toSender;
        sendError(emit, sessionId, ERROR_CODES.UPSTREAM_UNAVAILABLE, 'The service is unavailable');
      }
    } finally {
      if (this.running.get(sessionId) === turn) this.running.delete(sessionId);
      markEnded();
    }
  }

  /** Starts the call; a refusal before the stream (400/404/409) goes to the sender only. */
  private async open(
    { userId, sessionId, input, toSender }: TurnTarget,
    signal: AbortSignal,
  ): Promise<ReadableStream<Uint8Array> | undefined> {
    const headers = {
      accept: 'text/event-stream',
      [USER_ID_HEADER]: userId,
      [REQUEST_ID_HEADER]: randomUUID(),
    };
    const res = await this.post(sessionId, input, headers, signal);
    if (res.ok && res.body) return res.body;
    const error = ErrorResponse.safeParse(await res.json().catch(() => undefined));
    if (error.success) sendError(toSender, sessionId, error.data.code, error.data.message);
    else
      sendError(
        toSender,
        sessionId,
        ERROR_CODES.UPSTREAM_UNAVAILABLE,
        'The service is unavailable',
      );
    return undefined;
  }

  /** A recording goes as multipart (fetch sets the boundary); text and a watched video as JSON. */
  private post(
    sessionId: string,
    input: TurnInput,
    headers: Record<string, string>,
    signal: AbortSignal,
  ): Promise<Response> {
    const json = { ...headers, 'content-type': 'application/json' };
    switch (input.kind) {
      case 'audio':
        return fetch(this.url(`/sessions/${sessionId}/turns/audio`), {
          method: 'POST',
          headers,
          body: audioForm(input),
          signal,
        });
      case 'image':
        return fetch(this.url(`/sessions/${sessionId}/turns/image`), {
          method: 'POST',
          headers,
          body: imageForm({ ...input, sessionId }),
          signal,
        });
      case 'video-watched': {
        const { messageId, videoId, voice } = input;
        return fetch(this.url(`/sessions/${sessionId}/video-follow-ups`), {
          method: 'POST',
          headers: json,
          body: JSON.stringify({ messageId, videoId, voice }),
          signal,
        });
      }
      case 'host':
        return fetch(this.url(`/sessions/${sessionId}/turns/host`), {
          method: 'POST',
          headers: json,
          body: JSON.stringify({ voice: input.voice }),
          signal,
        });
      case 'text':
        return fetch(this.url(`/sessions/${sessionId}/turns`), {
          method: 'POST',
          headers: json,
          body: JSON.stringify({
            text: input.text,
            voice: input.voice,
            advanceStep: input.advanceStep,
          }),
          signal,
        });
    }
  }

  /**
   * Pushes the stream's events to the room; true when it ended with `done` and/or `error` (a
   * reply cut by a model failure sends both: the stopped message, then the error).
   */
  private async forward(
    turn: RunningTurn,
    sessionId: string,
    body: ReadableStream<Uint8Array>,
    toRoom: Emit,
  ): Promise<boolean> {
    let finished = false;
    for await (const event of readTurnStream(body)) {
      const outcome = this.relayEvent(turn, sessionId, event, toRoom);
      if (outcome === 'error') return true;
      if (outcome === 'finished') finished = true;
    }
    return finished;
  }

  /** One stream event → its socket event; says when the stream is over (`done`, `repeat`, `error`). */
  private relayEvent(
    turn: RunningTurn,
    sessionId: string,
    event: TurnStreamEvent,
    toRoom: Emit,
  ): StreamOutcome {
    const handlers = streamHandlers(turn, sessionId, toRoom);
    return (handlers[event.event] as (data: TurnStreamEvent['data']) => StreamOutcome)(event.data);
  }

  /** The reply stored after a Stop, looked up a few times while conversation-svc saves it. */
  private async stoppedReply(
    userId: string,
    sessionId: string,
    learnerSeq: number | undefined,
  ): Promise<ReplyDone> {
    let turnCount = 0;
    for (let poll = 0; poll < STOP_POLLS; poll++) {
      await sleep(STOP_POLL_MS);
      const session = await this.detail(userId, sessionId);
      if (!session) break;
      turnCount = session.turnCount;
      if (learnerSeq === undefined) break;
      const reply = session.messages.find((m) => m.author === 'partner' && m.seq > learnerSeq);
      if (reply) {
        const state = reply.state === 'complete' ? 'complete' : 'stopped';
        return { sessionId, message: reply, state, turnCount };
      }
    }
    return { sessionId, message: null, state: 'stopped', turnCount };
  }

  private async detail(userId: string, sessionId: string): Promise<SessionDetail | undefined> {
    try {
      const res = await this.http.send({
        method: 'GET',
        url: this.url(`/sessions/${sessionId}`),
        headers: { [USER_ID_HEADER]: userId },
      });
      const parsed = SessionDetail.safeParse(res.ok ? await res.json() : undefined);
      return parsed.success ? parsed.data : undefined;
    } catch {
      return undefined;
    }
  }

  private url(path: string): URL {
    return new URL(path, this.config.CONVERSATION_SVC_URL);
  }
}

type StreamOutcome = 'finished' | 'error' | undefined;

/** What each stream event of a turn becomes on the socket (research R1). */
function streamHandlers(
  turn: RunningTurn,
  sessionId: string,
  toRoom: Emit,
): {
  [K in TurnStreamEvent['event']]: (
    data: Extract<TurnStreamEvent, { event: K }>['data'],
  ) => StreamOutcome;
} {
  /** Sends one event to the room and keeps the stream going. */
  const push = <E extends ServerEvent>(event: E, payload: ServerPayload<E>): StreamOutcome => {
    toRoom(event, payload);
    return undefined;
  };
  return {
    transcript: (data) => {
      toRoom(SERVER_EVENTS.TURN_TRANSCRIPT, { text: data.text });
      return undefined;
    },
    accepted: (data) => {
      turn.learnerSeq = data.learnerMessage.seq;
      toRoom(SERVER_EVENTS.TURN_ACCEPTED, { message: data.learnerMessage });
      return undefined;
    },
    vocab: (data) => push(SERVER_EVENTS.VOCAB_USED, { sessionId, words: data.words }),
    // Feature 012: the cards of this turn, to every tab, as soon as they are known.
    corrections: (data) => push(SERVER_EVENTS.REPLY_CORRECTIONS, { sessionId, ...data }),
    // Feature 006: the video cards of this turn, to every tab, as soon as the search returned.
    videos: (data) => push(SERVER_EVENTS.REPLY_VIDEOS, { sessionId, ...data }),
    // Feature 007: the picture cards of this turn, to every tab, as soon as they are found.
    images: (data) => push(SERVER_EVENTS.REPLY_IMAGES, { sessionId, ...data }),
    // Feature 009: the session plan after this turn, to every tab, just before `reply:done`.
    mc: (data) => push(SERVER_EVENTS.MC_STATE, { sessionId, ...data }),
    // Feature 009: the closing reply ended the session; every tab learns it like after Kết thúc.
    ended: (data) => push(SERVER_EVENTS.SESSION_ENDED, { sessionId, ...data }),
    delta: (data) => {
      toRoom(SERVER_EVENTS.REPLY_DELTA, { sessionId, text: data.text });
      return undefined;
    },
    sentence: (data) => {
      toRoom(SERVER_EVENTS.REPLY_SENTENCE, data);
      return undefined;
    },
    audio: (data) => {
      toRoom(SERVER_EVENTS.REPLY_AUDIO, data);
      return undefined;
    },
    repeat: (data) => {
      // Not understood: a notice for the room, no message and no reply follow (FR-010).
      toRoom(SERVER_EVENTS.TURN_REPEAT, data);
      return 'finished';
    },
    done: ({ message, turnCount }) => {
      const state = message.state === 'stopped' ? 'stopped' : 'complete';
      toRoom(SERVER_EVENTS.REPLY_DONE, { sessionId, message, state, turnCount });
      return 'finished';
    },
    error: (data) => {
      sendError(toRoom, sessionId, data.code, data.message);
      return 'error';
    },
  };
}

function sendError(emit: Emit, sessionId: string, code: string, message: string): void {
  emit(SERVER_EVENTS.ERROR, { code, message, sessionId });
}
