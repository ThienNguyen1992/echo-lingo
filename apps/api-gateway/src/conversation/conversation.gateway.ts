import {
  CLIENT_EVENTS,
  CONVERSATION_ERROR_CODES,
  ClientPayloads,
  ERROR_CODES,
  SERVER_EVENTS,
  SOCKET_NAMESPACE,
} from '@echo-lingo/contracts';
import type { ClientPayload, ServerEvent, ServerPayload } from '@echo-lingo/contracts';
import { Logger } from '@nestjs/common';
import type { OnGatewayConnection, OnGatewayDisconnect, OnGatewayInit } from '@nestjs/websockets';
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import type { Namespace, Socket } from 'socket.io';

import { JwtAuthGuard } from '../auth/jwt-auth.guard';

import { checkAudioTurn } from './audio-turn';
import { ChatLimit } from './chat-limit';
import { checkImageTurn } from './image-upload';
import { authenticateSocket, tokenExpired } from './socket-auth';
import type { HandshakeAuth, SocketIdentity } from './socket-auth';
import { TurnRelay } from './turn-relay';
import type { Emit, TurnInput } from './turn-relay';

export type JoinAck = { ok: true } | { ok: false; code: string };

interface SocketData {
  userId?: string;
  /** Epoch seconds when the handshake token stops being valid. */
  expiresAt?: number;
}

const roomOf = (sessionId: string) => `session:${sessionId}`;
const userRoomOf = (userId: string) => `user:${userId}`;

/**
 * Socket.IO namespace `/conversation` (SD-09, SD-10, contracts/conversation-api.md): the browser
 * joins its session and sends text; the gateway relays each turn to conversation-svc and pushes
 * the events to every socket of the session. The handshake needs a valid access token.
 */
@WebSocketGateway({ namespace: SOCKET_NAMESPACE })
export class ConversationGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(ConversationGateway.name);
  private namespace?: Namespace;

  constructor(
    private readonly tokens: JwtAuthGuard,
    private readonly relay: TurnRelay,
    private readonly chatLimit: ChatLimit,
  ) {}

  /**
   * Checks the token before the connection completes: a refused handshake reaches the client as
   * `connect_error` with `data.code = UNAUTHENTICATED`, and no handler ever runs unauthenticated.
   */
  handleConnection(socket: Socket): void {
    const userId = this.activeUser(socket);
    if (userId) void socket.join(userRoomOf(userId));
  }

  afterInit(namespace: Namespace): void {
    this.namespace = namespace;
    namespace.use((socket, next) => {
      authenticateSocket(this.tokens, socket.handshake.auth as HandshakeAuth)
        .then((identity) => {
          if (!identity) {
            const error = new Error('Sign in to continue') as Error & { data?: unknown };
            error.data = { code: ERROR_CODES.UNAUTHENTICATED };
            next(error);
            return;
          }
          Object.assign(socket.data as SocketData, identity);
          next();
        })
        .catch((error: unknown) => next(error as Error));
    });
  }

  /**
   * The learner behind a socket, or undefined. An open socket outlives its 15-minute token, so
   * the expiry is checked on every event: an expired one gets `error UNAUTHENTICATED` and is
   * disconnected, and the browser refreshes its token and connects again (FR-026).
   */
  private activeUser(socket: Socket): string | undefined {
    const { userId, expiresAt } = socket.data as SocketData;
    if (!userId || expiresAt === undefined) return undefined;
    const identity: SocketIdentity = { userId, expiresAt };
    if (tokenExpired(identity)) {
      sendError(
        (event, payload) => socket.emit(event, payload),
        ERROR_CODES.UNAUTHENTICATED,
        'Sign in again to continue',
      );
      socket.disconnect(true);
      return undefined;
    }
    return userId;
  }

  /**
   * A socket that went away (closed tab, lost network) stops the reply it started: the call to
   * conversation-svc is aborted, the partial text is stored as stopped, and the rest of the room
   * is told (FR-026, scenario 3).
   */
  async handleDisconnect(socket: Socket): Promise<void> {
    const userId = (socket.data as SocketData).userId;
    const sessionId = this.relay.runningFor(socket.id);
    if (!userId || !sessionId) return;
    const done = await this.relay.cancel(userId, sessionId);
    if (done) this.emitToRoom(sessionId, SERVER_EVENTS.REPLY_DONE, done);
  }

  @SubscribeMessage(CLIENT_EVENTS.SESSION_JOIN)
  async join(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<JoinAck> {
    const userId = this.activeUser(socket);
    const payload = ClientPayloads[CLIENT_EVENTS.SESSION_JOIN].safeParse(body);
    if (!userId) return { ok: false, code: ERROR_CODES.UNAUTHENTICATED };
    if (!payload.success) return { ok: false, code: ERROR_CODES.VALIDATION_FAILED };
    const refused = await this.relay.refuseJoin(userId, payload.data.sessionId);
    if (refused) return { ok: false, code: refused };
    await socket.join(roomOf(payload.data.sessionId));
    // Feature 009: a page that joins (or reconnects) learns the stage and the time left at once.
    const plan = await this.relay.planOf(userId, payload.data.sessionId);
    if (plan) socket.emit(SERVER_EVENTS.MC_STATE, plan);
    return { ok: true };
  }

  @SubscribeMessage(CLIENT_EVENTS.TURN_TEXT)
  async turnText(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<void> {
    const userId = this.activeUser(socket);
    const toSender: Emit = (event, payload) => socket.emit(event, payload);
    const payload = ClientPayloads[CLIENT_EVENTS.TURN_TEXT].safeParse(body);
    if (!userId) return;
    if (!payload.success) {
      return sendError(toSender, ERROR_CODES.VALIDATION_FAILED, 'Write 1 to 1,000 characters');
    }
    const { sessionId, text, voice, advanceStep } = payload.data as ClientPayload<
      typeof CLIENT_EVENTS.TURN_TEXT
    >;
    await this.startTurn(socket, userId, sessionId, { kind: 'text', text, voice, advanceStep });
  }

  /**
   * The learner watched a video (feature 006, FR-019): the partner asks one open question. It is
   * counted in the same 30 messages/minute limit as `turn:text` and takes the session's one reply
   * slot; the page sends it once per card (the server refuses a second one with `FOLLOW_UP_DONE`).
   */
  @SubscribeMessage(CLIENT_EVENTS.VIDEO_WATCHED)
  async videoWatched(
    @ConnectedSocket() socket: Socket,
    @MessageBody() body: unknown,
  ): Promise<void> {
    const userId = this.activeUser(socket);
    const payload = ClientPayloads[CLIENT_EVENTS.VIDEO_WATCHED].safeParse(body);
    if (!userId) return;
    if (!payload.success) {
      return sendError(
        (event, data) => socket.emit(event, data),
        ERROR_CODES.VALIDATION_FAILED,
        'Bad request',
      );
    }
    const { sessionId, messageId, videoId, voice } = payload.data;
    await this.startTurn(socket, userId, sessionId, {
      kind: 'video-watched',
      messageId,
      videoId,
      voice,
    });
  }

  /**
   * The learner moves the guided session along (feature 009): "Bỏ qua khởi động", or the host speaks
   * because the learner stayed silent. Only a button changes a stage here, never a text; for a host turn
   * the service decides with its own clock whether it is due and refuses it (`MC_NOT_DUE`) if not.
   */
  @SubscribeMessage(CLIENT_EVENTS.MC_ADVANCE)
  async mcAdvance(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<void> {
    const userId = this.activeUser(socket);
    const payload = ClientPayloads[CLIENT_EVENTS.MC_ADVANCE].safeParse(body);
    if (!userId) return;
    const toSender: Emit = (event, data) => socket.emit(event, data);
    if (!payload.success) {
      return sendError(toSender, ERROR_CODES.VALIDATION_FAILED, 'Bad request');
    }
    const { sessionId, action, voice } = payload.data;
    if (!socket.rooms.has(roomOf(sessionId))) {
      return sendError(toSender, ERROR_CODES.NOT_FOUND, 'Join the conversation first', sessionId);
    }
    if (action === 'host_turn') {
      return this.startTurn(socket, userId, sessionId, { kind: 'host', voice });
    }
    const refused = await this.relay.skipWarmup(userId, sessionId);
    if (refused) return sendError(toSender, refused, 'The warm-up could not be skipped', sessionId);
    const plan = await this.relay.planOf(userId, sessionId);
    if (plan) this.emitToRoom(sessionId, SERVER_EVENTS.MC_STATE, plan);
  }

  /**
   * A spoken turn (feature 004): the recording is checked here (size, type), then relayed as
   * multipart. It shares the 30 messages/minute limit and the one-reply-at-a-time rule with typed
   * turns.
   */
  @SubscribeMessage(CLIENT_EVENTS.TURN_AUDIO)
  async turnAudio(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<void> {
    const userId = this.activeUser(socket);
    if (!userId) return;
    const checked = checkAudioTurn(body);
    if (!checked.ok) {
      return sendError(
        (event, payload) => socket.emit(event, payload),
        checked.code,
        checked.message,
        checked.sessionId,
      );
    }
    const { sessionId, audio, mime, voice } = checked.turn;
    await this.startTurn(socket, userId, sessionId, { kind: 'audio', audio, mime, voice });
  }

  /**
   * The learner adds a photo of their own (feature 007, research R7): the same per-learner limits, one reply at a
   * time and Stop as for text. Size, type and caption are checked before anything leaves the gateway; the photo
   * is only passed on, never stored here.
   */
  @SubscribeMessage(CLIENT_EVENTS.IMAGE_UPLOAD)
  async imageUpload(
    @ConnectedSocket() socket: Socket,
    @MessageBody() body: unknown,
  ): Promise<void> {
    const userId = this.activeUser(socket);
    if (!userId) return;
    const checked = checkImageTurn(body);
    if (!checked.ok) {
      return sendError(
        (event, payload) => socket.emit(event, payload),
        checked.code,
        checked.message,
        checked.sessionId,
      );
    }
    const { sessionId, ...photo } = checked.turn;
    await this.startTurn(socket, userId, sessionId, { kind: 'image', ...photo });
  }

  /** The checks every turn shares, then the relay (not awaited: the socket keeps listening). */
  private async startTurn(
    socket: Socket,
    userId: string,
    sessionId: string,
    input: TurnInput,
  ): Promise<void> {
    const toSender: Emit = (event, payload) => socket.emit(event, payload);
    if (!socket.rooms.has(roomOf(sessionId))) {
      return sendError(toSender, ERROR_CODES.NOT_FOUND, 'Join the conversation first', sessionId);
    }
    // FR-005: one reply at a time; the second message is refused before anything is stored.
    if (this.relay.isRunning(sessionId)) {
      return sendError(
        toSender,
        CONVERSATION_ERROR_CODES.REPLY_IN_PROGRESS,
        'The partner is still answering',
        sessionId,
      );
    }
    if (!(await this.chatLimit.allow(userId))) {
      return sendError(
        toSender,
        ERROR_CODES.RATE_LIMITED,
        'Too many messages, wait a moment',
        sessionId,
      );
    }
    const toRoom: Emit = (event, data) => this.emitToRoom(sessionId, event, data);
    // Not awaited: the socket keeps receiving (e.g. Stop) while the reply streams.
    void this.relay
      .relay({ userId, socketId: socket.id, sessionId, input, toRoom, toSender })
      .catch((error: unknown) => this.logger.error(`relay crashed: ${String(error)}`));
  }

  /** Stop (FR-007): aborts the running reply; the room gets `reply:done { state: 'stopped' }`. */
  @SubscribeMessage(CLIENT_EVENTS.TURN_CANCEL)
  async turnCancel(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<void> {
    const userId = this.activeUser(socket);
    const payload = ClientPayloads[CLIENT_EVENTS.TURN_CANCEL].safeParse(body);
    if (!userId || !payload.success) return;
    const { sessionId } = payload.data;
    if (!socket.rooms.has(roomOf(sessionId))) return;
    const done = await this.relay.cancel(userId, sessionId);
    if (done) this.emitToRoom(sessionId, SERVER_EVENTS.REPLY_DONE, done);
  }

  /**
   * End (FR-018): stops a running reply, ends the session in conversation-svc and tells every tab
   * with `session:ended { durationSec, turnCount }`. Ending twice gives the same values.
   */
  @SubscribeMessage(CLIENT_EVENTS.SESSION_END)
  async sessionEnd(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown): Promise<void> {
    const userId = this.activeUser(socket);
    const toSender: Emit = (event, payload) => socket.emit(event, payload);
    const payload = ClientPayloads[CLIENT_EVENTS.SESSION_END].safeParse(body);
    if (!userId) return;
    if (!payload.success) return sendError(toSender, ERROR_CODES.VALIDATION_FAILED, 'Bad request');
    const { sessionId } = payload.data;
    if (!socket.rooms.has(roomOf(sessionId))) {
      return sendError(toSender, ERROR_CODES.NOT_FOUND, 'Join the conversation first', sessionId);
    }
    const toRoom: Emit = (event, data) => this.emitToRoom(sessionId, event, data);
    const result = await this.relay.endSession(userId, sessionId, toRoom);
    if ('code' in result) {
      return sendError(toSender, result.code, 'The conversation could not be ended', sessionId);
    }
    const { durationSec, turnCount, targetWords } = result;
    this.emitToRoom(sessionId, SERVER_EVENTS.SESSION_ENDED, {
      sessionId,
      durationSec: durationSec ?? 0,
      turnCount,
      targetWords,
    });
  }

  /** Push (FB-12): tells every open tab of `userId` that its session report is ready. */
  notifyReportReady(userId: string, sessionId: string): void {
    this.namespace?.to(userRoomOf(userId)).emit(SERVER_EVENTS.REPORT_READY, { sessionId });
  }

  private emitToRoom<E extends ServerEvent>(
    sessionId: string,
    event: E,
    payload: ServerPayload<E>,
  ): void {
    this.namespace?.to(roomOf(sessionId)).emit(event, payload);
  }
}

function sendError(emit: Emit, code: string, message: string, sessionId?: string): void {
  emit(SERVER_EVENTS.ERROR, sessionId ? { code, message, sessionId } : { code, message });
}
