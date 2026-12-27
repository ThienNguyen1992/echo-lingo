'use client';

import {
  CLIENT_EVENTS,
  SERVER_EVENTS,
  SessionDetail,
  SOCKET_NAMESPACE,
} from '@echo-lingo/contracts';
import type { Message, ServerPayload, SessionPlan } from '@echo-lingo/contracts';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';

import { createConversationStore } from './conversation-store';
import type { ConversationState, ConversationStore } from './conversation-store';
import { useReplyVoice } from './use-reply-voice';

import { API_URL, apiAuthed } from '@/lib/api-client';
import { authStore, refreshSession } from '@/lib/auth-store';
import { useSpokenCheck } from '@/lib/corrections/use-spoken-check';
import type { SpokenChecks } from '@/lib/corrections/use-spoken-check';
import { STEP_COPY } from '@/lib/images/steps';
import { notifyReportReady } from '@/lib/report/report-notifications';
import type { AudioQueuePlayer } from '@/lib/voice/audio-queue-player';
import { interruptReply, sendAfterInterrupt } from '@/lib/voice/interrupt';

type JoinAck = { ok: true } | { ok: false; code: string };

export interface ConversationSocket {
  state: ConversationState;
  /** Sends a learner message (already trimmed and checked by the composer). */
  send(text: string): void;
  /**
   * Sends a recording of the learner's speech (feature 004). False when the socket is down: the
   * recording is not kept and the screen says so. A recording made while interrupting a reply
   * waits for that reply to end first, at most 2 s (T071).
   */
  sendAudio(audio: Blob, mime: string): boolean;
  /** Dừng: stops the reply being written and the voice (FR-007, FR-018). */
  stop(): void;
  /**
   * The learner starts to speak: when a reply is running its voice stops, the reply is stopped and
   * kept as stopped (FR-018). False when there was nothing to interrupt.
   */
  interrupt(): boolean;
  /**
   * Feature 006: the learner watched a card's video (its end, or "Đã xem xong"): the partner asks
   * one open question about it, as soon as nothing else is being said.
   */
  videoWatched(messageId: string, videoId: string): void;
  /**
   * Feature 007: **Sang bước tiếp** in an Image talk. It sends a fixed learner message with
   * `advanceStep`, and the partner asks the first question of the next step.
   */
  advanceStep(): void;
  /**
   * Feature 007: sends a photo of the learner's own, with an optional line. False when it could not go
   * (socket down, or a reply is running). The page keeps a local preview of it for this visit only.
   */
  sendPhoto(file: File, caption: string): Promise<boolean>;
  /** Feature 007: local previews of the photos added in this visit, by the id of their card (never from the server). */
  photoPreviews: Readonly<Record<string, string>>;
  /** Accuracy First: the words to say more clearly in the messages spoken on this page. */
  spokenChecks: SpokenChecks;
  /** Feature 009: "Bỏ qua khởi động": the plan goes to the main conversation; every tab gets the new plan. */
  skipWarmup(): void;
  /**
   * Feature 009: the learner stayed silent when the host's turn was due: the host speaks (the service checks
   * its own clock and refuses it if it is too early). Only while ready.
   */
  askHost(): void;
  /** Kết thúc: ends the conversation for good (FR-018). */
  end(): void;
  dismissError(): void;
  /** Closes the one-time "voice unavailable" note. */
  dismissVoiceNote(): void;
  /** Speaks a stored partner message (the opener of a new conversation; replays later). */
  speak(messageId: string): void;
  /** The play control: a click unlocks sound the browser blocked (FR-017). */
  unlockSound(): void;
  /** Trình phát âm thanh hàng đợi (cung cấp `analyser` cho vòng lặp miệng của nhân vật). */
  player: AudioQueuePlayer;
}

/**
 * T038: one Socket.IO connection to the gateway's `/conversation` namespace for a session. It
 * connects with the in-memory access token (refreshed once if the handshake is refused), joins
 * the session room and turns server events into store actions.
 */
export function useConversationSocket(
  sessionId: string,
  initialMessages: Message[],
  partnerVoice = true,
  initialUsedWords: string[] = [],
  initialPlan: SessionPlan | null = null,
): ConversationSocket {
  const [store] = useState(createConversationStore);
  const [socket, setSocket] = useState<Socket | null>(null);
  const { player, ownTurn, beginTurn, silence, speak, unlockSound } = useReplyVoice(
    sessionId,
    store,
  );
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

  const { keepForCheck, spokenChecks } = useSpokenCheck(state.messages);

  useEffect(() => {
    store.dispatch({
      type: 'loaded',
      messages: initialMessages,
      usedWords: initialUsedWords,
      plan: initialPlan,
    });
  }, [store, initialMessages, initialUsedWords, initialPlan]);

  useEffect(() => {
    const connection = openConnection(sessionId, store, player, ownTurn);
    setSocket(connection.client);
    return () => {
      connection.close();
      setSocket(null);
    };
  }, [sessionId, store, player, ownTurn]);

  const send = useCallback(
    (text: string) => {
      beginTurn();
      socket?.emit(CLIENT_EVENTS.TURN_TEXT, { sessionId, text, voice: partnerVoice });
    },
    [socket, sessionId, partnerVoice, beginTurn],
  );
  const sendAudio = useCallback(
    (audio: Blob, mime: string) => {
      if (!socket?.connected) return false;
      const emit = () => {
        beginTurn();
        keepForCheck(audio, store.getSnapshot().messages);
        void audio.arrayBuffer().then((bytes) => {
          socket.emit(CLIENT_EVENTS.TURN_AUDIO, {
            sessionId,
            audio: bytes,
            mime,
            voice: partnerVoice,
          });
        });
        store.dispatch({ type: 'audioSent' });
      };
      if (store.getSnapshot().status !== 'replying') {
        emit();
        return true;
      }
      // The learner cut in: the server takes one reply at a time, so wait until it has closed
      // the stopped one (`reply:done`), and say so if that takes longer than 2 s.
      void sendAfterInterrupt(
        { isDone: () => store.getSnapshot().status !== 'replying', subscribe: store.subscribe },
        emit,
      ).then((result) => {
        if (result === 'busy') store.dispatch({ type: 'interruptBusy' });
      });
      return true;
    },
    [socket, sessionId, store, partnerVoice, beginTurn, keepForCheck],
  );
  const { sendPhoto, photoPreviews } = usePhotos({
    socket,
    sessionId,
    store,
    partnerVoice,
    beginTurn,
  });
  const advanceStep = useCallback(() => {
    if (!socket?.connected || store.getSnapshot().status !== 'ready') return;
    beginTurn();
    socket.emit(CLIENT_EVENTS.TURN_TEXT, {
      sessionId,
      text: STEP_COPY.advanceRequest,
      voice: partnerVoice,
      advanceStep: true,
    });
  }, [socket, sessionId, store, partnerVoice, beginTurn]);
  const videoWatched = useWatchedVideos({
    socket,
    sessionId,
    store,
    partnerVoice,
    beginTurn,
    state,
  });
  const skipWarmup = useCallback(() => {
    if (!socket?.connected) return;
    socket.emit(CLIENT_EVENTS.MC_ADVANCE, { sessionId, action: 'skip_warmup' });
  }, [socket, sessionId]);
  const askHost = useCallback(() => {
    if (!socket?.connected || store.getSnapshot().status !== 'ready') return;
    beginTurn();
    socket.emit(CLIENT_EVENTS.MC_ADVANCE, { sessionId, action: 'host_turn', voice: partnerVoice });
  }, [socket, sessionId, store, partnerVoice, beginTurn]);
  const end = useCallback(() => {
    store.dispatch({ type: 'endRequested' });
    socket?.emit(CLIENT_EVENTS.SESSION_END, { sessionId });
  }, [socket, sessionId, store]);
  const stop = useCallback(() => {
    silence(); // before the server confirms (SC-004)
    store.dispatch({ type: 'stopRequested' });
    socket?.emit(CLIENT_EVENTS.TURN_CANCEL, { sessionId });
  }, [socket, sessionId, store, silence]);
  const interrupt = useCallback(
    () =>
      interruptReply({
        isReplying: () => store.getSnapshot().status === 'replying',
        silence,
        cancel: () => {
          store.dispatch({ type: 'stopRequested' });
          socket?.emit(CLIENT_EVENTS.TURN_CANCEL, { sessionId });
        },
      }),
    [socket, sessionId, store, silence],
  );
  const dismissError = useCallback(() => store.dispatch({ type: 'dismissError' }), [store]);
  const dismissVoiceNote = useCallback(() => store.dispatch({ type: 'dismissVoiceNote' }), [store]);
  return {
    state,
    send,
    sendAudio,
    stop,
    interrupt,
    videoWatched,
    advanceStep,
    sendPhoto,
    photoPreviews,
    spokenChecks,
    skipWarmup,
    askHost,
    end,
    dismissError,
    dismissVoiceNote,
    speak,
    unlockSound,
    player,
  };
}

/**
 * Opens the socket for a session and keeps it joined (FR-026): every (re)connection joins the
 * room, and a join after the first reads the stored conversation again and replaces the list.
 * The browser going offline shows the banner at once; going online reconnects at once.
 */
function openConnection(
  sessionId: string,
  store: ConversationStore,
  player: AudioQueuePlayer,
  ownTurn: { current: boolean },
) {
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
  client.on('disconnect', () => {
    player.stop();
    store.dispatch({ type: 'disconnected' });
  });
  bindServerEvents(client, sessionId, store, player, ownTurn, () => void reauthenticate());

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
        ? {
            durationSec: session.durationSec ?? 0,
            turnCount: session.turnCount,
            targetWords: session.targetWords ?? null,
          }
        : null;
    store.dispatch({
      type: 'snapshot',
      messages: session.messages,
      ended,
      usedWords: session.usedWords.map((u) => u.word),
      plan: session.plan ?? null,
    });
  } catch {
    // Stay with what is on screen; the next reconnection tries again.
  }
}

/** Server events of the session → store actions (events of other sessions are ignored). */
function bindServerEvents(
  client: Socket,
  sessionId: string,
  store: ConversationStore,
  player: AudioQueuePlayer,
  ownTurn: { current: boolean },
  onUnauthenticated: () => void,
): void {
  client.on(
    SERVER_EVENTS.TURN_TRANSCRIPT,
    (p: ServerPayload<typeof SERVER_EVENTS.TURN_TRANSCRIPT>) =>
      store.dispatch({ type: 'transcript', text: p.text }),
  );
  client.on(SERVER_EVENTS.TURN_REPEAT, (p: ServerPayload<typeof SERVER_EVENTS.TURN_REPEAT>) => {
    if (!ownTurn.current) return; // only the tab that spoke is told and hears it
    ownTurn.current = false;
    store.dispatch({ type: 'repeat', notice: p });
    player.enqueue(0, p.audioBase64);
  });
  client.on(SERVER_EVENTS.TURN_ACCEPTED, (p: ServerPayload<typeof SERVER_EVENTS.TURN_ACCEPTED>) =>
    store.dispatch({ type: 'accepted', message: p.message }),
  );
  client.on(SERVER_EVENTS.REPLY_DELTA, (p: ServerPayload<typeof SERVER_EVENTS.REPLY_DELTA>) => {
    if (p.sessionId === sessionId) store.dispatch({ type: 'delta', text: p.text });
  });
  client.on(
    SERVER_EVENTS.REPLY_SENTENCE,
    (p: ServerPayload<typeof SERVER_EVENTS.REPLY_SENTENCE>) => {
      if (ownTurn.current) store.dispatch({ type: 'sentence', index: p.index, text: p.text });
    },
  );
  client.on(SERVER_EVENTS.REPLY_AUDIO, (p: ServerPayload<typeof SERVER_EVENTS.REPLY_AUDIO>) => {
    if (!ownTurn.current) return;
    store.dispatch({ type: 'sentenceAudio', index: p.index, ok: p.audioBase64 !== null });
    player.enqueue(p.index, p.audioBase64);
  });
  client.on(SERVER_EVENTS.REPLY_DONE, (p: ServerPayload<typeof SERVER_EVENTS.REPLY_DONE>) => {
    if (p.sessionId !== sessionId) return;
    const at = new Date().toISOString();
    store.dispatch({ type: 'done', message: p.message, state: p.state, at });
    ownTurn.current = false;
    if (!player.busy) store.dispatch({ type: 'speaking', index: null });
  });
  client.on(
    SERVER_EVENTS.REPLY_CORRECTIONS,
    (p: ServerPayload<typeof SERVER_EVENTS.REPLY_CORRECTIONS>) => {
      if (p.sessionId !== sessionId) return;
      const { messageId, cards, hiddenCount } = p;
      store.dispatch({ type: 'corrections', event: { messageId, cards, hiddenCount } });
    },
  );
  client.on(SERVER_EVENTS.REPLY_IMAGES, (p: ServerPayload<typeof SERVER_EVENTS.REPLY_IMAGES>) => {
    if (p.sessionId === sessionId) store.dispatch({ type: 'images', cards: p.cards });
  });
  client.on(SERVER_EVENTS.REPLY_VIDEOS, (p: ServerPayload<typeof SERVER_EVENTS.REPLY_VIDEOS>) => {
    if (p.sessionId === sessionId) store.dispatch({ type: 'videos', cards: p.cards });
  });
  // Feature 009: the stage and the time, on joining, after a turn or a skip (the same for every tab).
  client.on(SERVER_EVENTS.MC_STATE, (p: ServerPayload<typeof SERVER_EVENTS.MC_STATE>) => {
    if (p.sessionId !== sessionId) return;
    store.dispatch({
      type: 'mcState',
      plan: p.plan,
      serverNow: p.serverNow,
      receivedAt: Date.now(),
    });
  });
  client.on(SERVER_EVENTS.VOCAB_USED, (p: ServerPayload<typeof SERVER_EVENTS.VOCAB_USED>) => {
    if (p.sessionId === sessionId) store.dispatch({ type: 'vocabUsed', words: p.words });
  });
  client.on(SERVER_EVENTS.SESSION_ENDED, (p: ServerPayload<typeof SERVER_EVENTS.SESSION_ENDED>) => {
    if (p.sessionId !== sessionId) return;
    store.dispatch({
      type: 'ended',
      durationSec: p.durationSec,
      turnCount: p.turnCount,
      targetWords: p.targetWords ?? null,
    });
  });
  client.on(SERVER_EVENTS.REPORT_READY, (p: ServerPayload<typeof SERVER_EVENTS.REPORT_READY>) => {
    notifyReportReady(p.sessionId);
  });
  client.on(SERVER_EVENTS.ERROR, (p: ServerPayload<typeof SERVER_EVENTS.ERROR>) => {
    if (p.code === 'UNAUTHENTICATED') return onUnauthenticated();
    if (p.sessionId && p.sessionId !== sessionId) return;
    // Feature 009: the service's clock said it is too early for the host; the page asks again later.
    if (p.code === 'MC_NOT_DUE') {
      ownTurn.current = false;
      return;
    }
    ownTurn.current = false;
    // The question of this video was already asked (another tab was first): nothing to show.
    if (p.code === 'FOLLOW_UP_DONE') {
      return store.dispatch({ type: 'done', message: null, state: 'complete', at: '' });
    }
    store.dispatch({ type: 'error', code: p.code });
  });
}

/** The ids of the learner's own-photo cards, in the order of the messages. */
function ownPhotoCards(messages: readonly Message[]): string[] {
  return messages
    .filter((m) => m.author === 'learner')
    .flatMap((m) => m.images ?? [])
    .flatMap((c) => (c.kind === 'upload' ? [c.id] : []));
}

function usePhotoPreviewBinding(
  store: ConversationStore,
  setPreviews: React.Dispatch<React.SetStateAction<Record<string, string>>>,
) {
  /** The preview of the photo just sent, and the own-photo cards that were already there when it went. */
  const waiting = useRef<{ url: string; before: ReadonlySet<string> } | null>(null);
  const urls = useRef<string[]>([]);
  const { messages, error } = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot,
  );
  useEffect(() => {
    const sent = waiting.current;
    if (!sent) return;
    // Only a card that came after the send: an older own photo (no preview after a reload) is not this one.
    const card = ownPhotoCards(messages).find((id) => !sent.before.has(id));
    if (!card) return;
    waiting.current = null;
    setPreviews((known) => ({ ...known, [card]: sent.url }));
  }, [messages, setPreviews]);
  useEffect(() => {
    if (error && waiting.current) {
      URL.revokeObjectURL(waiting.current.url);
      waiting.current = null;
    }
  }, [error]);
  useEffect(
    () => () => {
      for (const url of urls.current) URL.revokeObjectURL(url);
    },
    [],
  );
  return { waiting, urls };
}

/**
 * Feature 006 (FR-019): reports a watched video. A video can end while the partner is answering or the
 * socket is down, and its card reports only once, so the report waits until the conversation is idle.
 */
function useWatchedVideos({
  socket,
  sessionId,
  store,
  partnerVoice,
  beginTurn,
  state,
}: {
  socket: Socket | null;
  sessionId: string;
  store: ConversationStore;
  partnerVoice: boolean;
  beginTurn: () => void;
  state: ConversationState;
}) {
  const [waiting, setWaiting] = useState<{ messageId: string; videoId: string }[]>([]);
  const { status, reconnecting, ending, ended, speech } = state;
  const idle =
    status === 'ready' && !reconnecting && !ending && !ended && (speech?.speaking ?? null) === null;

  useEffect(() => {
    const [video, ...rest] = waiting;
    if (!video || !idle || !socket?.connected) return;
    setWaiting(rest);
    beginTurn();
    store.dispatch({ type: 'videoWatched', ...video });
    socket.emit(CLIENT_EVENTS.VIDEO_WATCHED, { sessionId, ...video, voice: partnerVoice });
  }, [waiting, idle, socket, sessionId, store, partnerVoice, beginTurn]);

  return useCallback(
    (messageId: string, videoId: string) =>
      setWaiting((videos) => [...videos, { messageId, videoId }]),
    [],
  );
}

/**
 * Feature 007 (US4): adding the learner's own photo. The photo goes to the gateway as bytes; the page keeps an
 * object URL of the file as a local preview and ties it to the id of the card the server answers with, so the
 * learner sees the photo for this visit and the server keeps nothing (SD-15).
 */
function usePhotos({
  socket,
  sessionId,
  store,
  partnerVoice,
  beginTurn,
}: {
  socket: Socket | null;
  sessionId: string;
  store: ConversationStore;
  partnerVoice: boolean;
  beginTurn: () => void;
}) {
  const [photoPreviews, setPreviews] = useState<Record<string, string>>({});
  const { waiting, urls } = usePhotoPreviewBinding(store, setPreviews);

  const sendPhoto = useCallback(
    async (file: File, caption: string) => {
      if (!socket?.connected || store.getSnapshot().status !== 'ready') return false;
      const image = await file.arrayBuffer();
      beginTurn();
      const url = URL.createObjectURL(file);
      urls.current.push(url);
      waiting.current = { url, before: new Set(ownPhotoCards(store.getSnapshot().messages)) };
      socket.emit(CLIENT_EVENTS.IMAGE_UPLOAD, {
        sessionId,
        image,
        mime: file.type,
        ...(caption ? { text: caption } : {}),
        voice: partnerVoice,
      });
      return true;
    },
    [socket, sessionId, store, partnerVoice, beginTurn, urls, waiting],
  );
  return { sendPhoto, photoPreviews };
}
