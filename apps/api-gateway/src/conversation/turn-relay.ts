import { randomUUID } from 'node:crypto';

import {
  ERROR_CODES,
  ErrorResponse,
  REQUEST_ID_HEADER,
  SERVER_EVENTS,
  USER_ID_HEADER,
} from '@echo-lingo/contracts';
import type { ServerEvent, ServerPayload } from '@echo-lingo/contracts';
import { APP_CONFIG, HTTP_CLIENT } from '@echo-lingo/nest-common';
import type { HttpClient } from '@echo-lingo/nest-common';
import { Inject, Injectable, Logger } from '@nestjs/common';

import type { GatewayConfig } from '../config/env.schema';

import { readTurnStream } from './sse-reader';

/** Longest a reply may take end to end before the room is told it timed out. */
export const TURN_TIMEOUT_MS = 120_000;

/** Sends a server event to the room of the session or to the sender alone. */
export type Emit = <E extends ServerEvent>(event: E, payload: ServerPayload<E>) => void;

export interface TurnTarget {
  userId: string;
  sessionId: string;
  text: string;
  /** Every socket that joined the session (all the learner's tabs). */
  toRoom: Emit;
  /** The socket that sent the message (refusals before anything was stored). */
  toSender: Emit;
}

/**
 * Relays one learner turn to conversation-svc's internal SSE endpoint and its events to the
 * session room (research R1/R12): one call per session at a time, `x-user-id` from the verified
 * token, a fresh `x-request-id`, 120 s budget. Stopping a reply = aborting this call.
 */
@Injectable()
export class TurnRelay {
  private readonly logger = new Logger(TurnRelay.name);
  private readonly running = new Map<string, AbortController>();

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

  isRunning(sessionId: string): boolean {
    return this.running.has(sessionId);
  }

  /** Aborts the running call of a session (Stop); false when none runs. */
  cancel(sessionId: string): boolean {
    const controller = this.running.get(sessionId);
    controller?.abort();
    return controller !== undefined;
  }

  async relay(target: TurnTarget): Promise<void> {
    const { sessionId, toRoom, toSender } = target;
    const controller = new AbortController();
    this.running.set(sessionId, controller);
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(TURN_TIMEOUT_MS)]);
    let streaming = false;
    try {
      const body = await this.open(target, signal);
      if (!body) return;
      streaming = true;
      const finished = await this.forward(sessionId, body, toRoom);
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
      if (this.running.get(sessionId) === controller) this.running.delete(sessionId);
    }
  }

  /** Starts the call; a refusal before the stream (400/404/409) goes to the sender only. */
  private async open(
    { userId, sessionId, text, toSender }: TurnTarget,
    signal: AbortSignal,
  ): Promise<ReadableStream<Uint8Array> | undefined> {
    const res = await fetch(this.url(`/sessions/${sessionId}/turns`), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'text/event-stream',
        [USER_ID_HEADER]: userId,
        [REQUEST_ID_HEADER]: randomUUID(),
      },
      body: JSON.stringify({ text }),
      signal,
    });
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

  /** Pushes the stream's events to the room; true when it ended with `done` or `error`. */
  private async forward(
    sessionId: string,
    body: ReadableStream<Uint8Array>,
    toRoom: Emit,
  ): Promise<boolean> {
    for await (const event of readTurnStream(body)) {
      switch (event.event) {
        case 'accepted':
          toRoom(SERVER_EVENTS.TURN_ACCEPTED, { message: event.data.learnerMessage });
          break;
        case 'delta':
          toRoom(SERVER_EVENTS.REPLY_DELTA, { sessionId, text: event.data.text });
          break;
        case 'done': {
          const { message, turnCount } = event.data;
          const state = message.state === 'stopped' ? 'stopped' : 'complete';
          toRoom(SERVER_EVENTS.REPLY_DONE, { sessionId, message, state, turnCount });
          return true;
        }
        case 'error':
          sendError(toRoom, sessionId, event.data.code, event.data.message);
          return true;
      }
    }
    return false;
  }

  private url(path: string): URL {
    return new URL(path, this.config.CONVERSATION_SVC_URL);
  }
}

function sendError(emit: Emit, sessionId: string, code: string, message: string): void {
  emit(SERVER_EVENTS.ERROR, { code, message, sessionId });
}
