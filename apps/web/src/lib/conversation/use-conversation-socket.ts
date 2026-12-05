'use client';

import { CLIENT_EVENTS, SERVER_EVENTS, SOCKET_NAMESPACE } from '@echo-lingo/contracts';
import type { Message, ServerPayload } from '@echo-lingo/contracts';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';

import { createConversationStore } from './conversation-store';
import type { ConversationState } from './conversation-store';

import { API_URL } from '@/lib/api-client';
import { authStore, refreshSession } from '@/lib/auth-store';

type JoinAck = { ok: true } | { ok: false; code: string };

export interface ConversationSocket {
  state: ConversationState;
  /** Sends a learner message (already trimmed and checked by the composer). */
  send(text: string): void;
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
    const client = io(`${API_URL}${SOCKET_NAMESPACE}`, {
      // A function: every (re)connection sends the current token.
      auth: (cb) => cb({ token: authStore.getSnapshot().accessToken }),
    });
    let refreshed = false;
    const join = async () => {
      const ack = (await client.emitWithAck(CLIENT_EVENTS.SESSION_JOIN, { sessionId })) as JoinAck;
      store.dispatch(ack.ok ? { type: 'joined' } : { type: 'error', code: ack.code });
    };
    client.on('connect', () => void join());
    client.on('connect_error', async (error: Error & { data?: { code?: string } }) => {
      if (error.data?.code !== 'UNAUTHENTICATED') return;
      // The token expired (15 min): refresh once, then reconnect with the new one.
      if (!refreshed && (await refreshSession())) {
        refreshed = true;
        client.connect();
      } else {
        store.dispatch({ type: 'error', code: 'UNAUTHENTICATED' });
      }
    });
    client.on('disconnect', () => store.dispatch({ type: 'disconnected' }));
    client.on(SERVER_EVENTS.TURN_ACCEPTED, (p: ServerPayload<typeof SERVER_EVENTS.TURN_ACCEPTED>) =>
      store.dispatch({ type: 'accepted', message: p.message }),
    );
    client.on(SERVER_EVENTS.REPLY_DELTA, (p: ServerPayload<typeof SERVER_EVENTS.REPLY_DELTA>) => {
      if (p.sessionId === sessionId) store.dispatch({ type: 'delta', text: p.text });
    });
    client.on(SERVER_EVENTS.REPLY_DONE, (p: ServerPayload<typeof SERVER_EVENTS.REPLY_DONE>) => {
      if (p.sessionId === sessionId) store.dispatch({ type: 'done', message: p.message });
    });
    client.on(SERVER_EVENTS.ERROR, (p: ServerPayload<typeof SERVER_EVENTS.ERROR>) => {
      if (!p.sessionId || p.sessionId === sessionId)
        store.dispatch({ type: 'error', code: p.code });
    });
    setSocket(client);
    return () => {
      client.disconnect();
      setSocket(null);
    };
  }, [sessionId, store]);

  const send = useCallback(
    (text: string) => socket?.emit(CLIENT_EVENTS.TURN_TEXT, { sessionId, text }),
    [socket, sessionId],
  );
  const dismissError = useCallback(() => store.dispatch({ type: 'dismissError' }), [store]);
  return { state, send, dismissError };
}
