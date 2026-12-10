'use client';

import {
  CLIENT_EVENTS,
  SERVER_EVENTS,
  SessionDetail,
  SOCKET_NAMESPACE,
} from '@echo-lingo/contracts';
import type { Message, ServerPayload } from '@echo-lingo/contracts';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';

import { createConversationStore } from './conversation-store';
import type { ConversationState, ConversationStore } from './conversation-store';

import { API_URL, apiAuthed } from '@/lib/api-client';
import { authStore, refreshSession } from '@/lib/auth-store';

type JoinAck = { ok: true } | { ok: false; code: string };

export interface ConversationSocket {
  state: ConversationState;
  /** Sends a learner message (already trimmed and checked by the composer). */
  send(text: string): void;
  /**
   * Sends a recording of the learner's speech (feature 004). False when the socket is down: the
   * recording is not kept and the screen says so.
   */
  sendAudio(audio: Blob, mime: string): boolean;
  /** Dừng: stops the reply being written (FR-007). */
  stop(): void;
  /** Kết thúc: ends the conversation for good (FR-018). */
  end(): void;
  dismissError(): void;
}

/**
 * T038: one Socket.IO connection to the gateway's `/conversation` namespace for a session. It
 * connects with the in-memory access token (refreshed once if the handshake is refused), joins
 * the session room and turns server events into store actions.
 */
export function useConversationSocket(
  sessionId: string,
  initialMessages: Message[],
): ConversationSocket {
  const [store] = useState(createConversationStore);
  const [socket, setSocket] = useState<Socket | null>(null);
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

  useEffect(() => {
    store.dispatch({ type: 'loaded', messages: initialMessages });
  }, [store, initialMessages]);

  useEffect(() => {
    const connection = openConnection(sessionId, store);
    setSocket(connection.client);
    return () => {
      connection.close();
      setSocket(null);
    };
  }, [sessionId, store]);

  const send = useCallback(
    (text: string) => socket?.emit(CLIENT_EVENTS.TURN_TEXT, { sessionId, text }),
    [socket, sessionId],
  );
  const sendAudio = useCallback(
    (audio: Blob, mime: string) => {
      if (!socket?.connected) return false;
      void audio.arrayBuffer().then((bytes) => {
        socket.emit(CLIENT_EVENTS.TURN_AUDIO, { sessionId, audio: bytes, mime, voice: true });
      });
      store.dispatch({ type: 'audioSent' });
      return true;
    },
    [socket, sessionId, store],
  );
  const end = useCallback(() => {
    store.dispatch({ type: 'endRequested' });
    socket?.emit(CLIENT_EVENTS.SESSION_END, { sessionId });
  }, [socket, sessionId, store]);
  const stop = useCallback(() => {
    store.dispatch({ type: 'stopRequested' });
    socket?.emit(CLIENT_EVENTS.TURN_CANCEL, { sessionId });
  }, [socket, sessionId, store]);
  const dismissError = useCallback(() => store.dispatch({ type: 'dismissError' }), [store]);
  return { state, send, sendAudio, stop, end, dismissError };
}

/**
 * Opens the socket for a session and keeps it joined (FR-026): every (re)connection joins the
 * room, and a join after the first reads the stored conversation again and replaces the list.
 * The browser going offline shows the banner at once; going online reconnects at once.
 */
function openConnection(sessionId: string, store: ConversationStore) {
  const client = io(`${API_URL}${SOCKET_NAMESPACE}`, {
    // A function: every (re)connection sends the current token.
    auth: (cb) => cb({ token: authStore.getSnapshot().accessToken }),
  });
  let refreshed = false;
  let joinedBefore = false;

  const join = async () => {
    const ack = (await client.emitWithAck(CLIENT_EVENTS.SESSION_JOIN, { sessionId })) as JoinAck;
    if (!ack.ok) return store.dispatch({ type: 'error', code: ack.code });
    if (joinedBefore) await reloadSnapshot(sessionId, store);
    joinedBefore = true;
    store.dispatch({ type: 'joined' });
  };
  // The token expired (15 min): refresh it, then connect again with the new one.
  const reauthenticate = async () => {
    if (!(await refreshSession()))
      return store.dispatch({ type: 'error', code: 'UNAUTHENTICATED' });
    client.disconnect();
    client.connect();
  };

  client.on('connect', () => {
    refreshed = false;
    void join();
  });
  client.on('connect_error', async (error: Error & { data?: { code?: string } }) => {
    if (error.data?.code !== 'UNAUTHENTICATED') return;
    if (refreshed) return store.dispatch({ type: 'error', code: 'UNAUTHENTICATED' });
    refreshed = true;
    await reauthenticate();
  });
  client.on('disconnect', () => store.dispatch({ type: 'disconnected' }));
  bindServerEvents(client, sessionId, store, () => void reauthenticate());

  const onOffline = () => store.dispatch({ type: 'disconnected' });
  // Back online: reconnect now (or, if the socket never noticed, join again to refresh the list).
  const onOnline = () => (client.connected ? void join() : client.connect());
  window.addEventListener('offline', onOffline);
  window.addEventListener('online', onOnline);
  return {
    client,
    close() {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      client.disconnect();
    },
  };
}

/** The stored conversation replaces the list; a failure leaves the list as it is. */
async function reloadSnapshot(sessionId: string, store: ConversationStore): Promise<void> {
  try {
    const session = await apiAuthed(`/api/sessions/${sessionId}`, SessionDetail);
    const ended =
      session.status === 'ended'
        ? { durationSec: session.durationSec ?? 0, turnCount: session.turnCount }
        : null;
    store.dispatch({ type: 'snapshot', messages: session.messages, ended });
  } catch {
    // Stay with what is on screen; the next reconnection tries again.
  }
}

/** Server events of the session → store actions (events of other sessions are ignored). */
function bindServerEvents(
  client: Socket,
  sessionId: string,
  store: ConversationStore,
  onUnauthenticated: () => void,
): void {
  client.on(
    SERVER_EVENTS.TURN_TRANSCRIPT,
    (p: ServerPayload<typeof SERVER_EVENTS.TURN_TRANSCRIPT>) =>
      store.dispatch({ type: 'transcript', text: p.text }),
  );
  client.on(SERVER_EVENTS.TURN_ACCEPTED, (p: ServerPayload<typeof SERVER_EVENTS.TURN_ACCEPTED>) =>
    store.dispatch({ type: 'accepted', message: p.message }),
  );
  client.on(SERVER_EVENTS.REPLY_DELTA, (p: ServerPayload<typeof SERVER_EVENTS.REPLY_DELTA>) => {
    if (p.sessionId === sessionId) store.dispatch({ type: 'delta', text: p.text });
  });
  client.on(SERVER_EVENTS.REPLY_DONE, (p: ServerPayload<typeof SERVER_EVENTS.REPLY_DONE>) => {
    if (p.sessionId !== sessionId) return;
    const at = new Date().toISOString();
    store.dispatch({ type: 'done', message: p.message, state: p.state, at });
  });
  client.on(SERVER_EVENTS.SESSION_ENDED, (p: ServerPayload<typeof SERVER_EVENTS.SESSION_ENDED>) => {
    if (p.sessionId !== sessionId) return;
    store.dispatch({ type: 'ended', durationSec: p.durationSec, turnCount: p.turnCount });
  });
  client.on(SERVER_EVENTS.ERROR, (p: ServerPayload<typeof SERVER_EVENTS.ERROR>) => {
    if (p.code === 'UNAUTHENTICATED') return onUnauthenticated();
    if (!p.sessionId || p.sessionId === sessionId) store.dispatch({ type: 'error', code: p.code });
  });
}
