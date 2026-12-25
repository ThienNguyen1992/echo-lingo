'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import type { ConversationStore } from './conversation-store';

import { AudioQueuePlayer } from '@/lib/voice/audio-queue-player';
import { streamReplay } from '@/lib/voice/replay';
import { createReplayGuard } from '@/lib/voice/replay-guard';

export interface ReplyVoice {
  player: AudioQueuePlayer;
  /**
   * True while a reply this tab asked for is being written: only that tab plays the voice, the
   * other tabs of the conversation show the text (T055).
   */
  ownTurn: { current: boolean };
  /** A new turn starts: what is still being spoken stops and this tab plays the coming reply. */
  beginTurn(): void;
  /** Silence at once (Stop), before the server confirms (SC-004). */
  silence(): void;
  /** Speaks a stored partner message (the opener of a new conversation; replays later). */
  speak(messageId: string): void;
  /** The play control: a click unlocks sound the browser blocked (FR-017). */
  unlockSound(): void;
}

/**
 * T052/T054/T055: the sound side of a conversation screen. It owns the `AudioQueuePlayer`, tells
 * the store which sentence is heard and whether the browser keeps sound locked, and speaks
 * stored messages through the replay route.
 */
export function useReplyVoice(sessionId: string, store: ConversationStore): ReplyVoice {
  const [player] = useState(() => new AudioQueuePlayer());
  const [replays] = useState(createReplayGuard);
  const ownTurn = useRef(false);

  useEffect(() => {
    const unsubscribe = player.subscribe((event) => {
      if (event.type === 'start') store.dispatch({ type: 'speaking', index: event.index });
      else if (event.type === 'idle') store.dispatch({ type: 'speaking', index: null });
      else if (event.type === 'blocked') {
        store.dispatch({ type: 'soundBlocked', blocked: event.blocked });
      }
    });
    return () => {
      unsubscribe();
      replays.cancel();
      player.stop();
    };
  }, [player, replays, store]);

  const silence = useCallback(() => {
    replays.cancel(); // a replay still arriving must not start again
    player.stop();
    store.dispatch({ type: 'speechCleared' });
  }, [player, replays, store]);

  const beginTurn = useCallback(() => {
    silence();
    ownTurn.current = true;
    void player.unlock(); // the click or key press that sent the turn allows sound
  }, [player, silence]);

  const speak = useCallback(
    (messageId: string) => {
      silence(); // a new replay stops any other playback (FR-019)
      const run = replays.begin();
      store.dispatch({ type: 'replayStarted', messageId });
      void player.unlock();
      streamReplay(
        sessionId,
        messageId,
        (line) => {
          if (!run.current()) return; // only the newest replay is heard
          store.dispatch({ type: 'sentence', index: line.index, text: line.text });
          store.dispatch({
            type: 'sentenceAudio',
            index: line.index,
            ok: line.audioBase64 !== null,
          });
          player.enqueue(line.index, line.audioBase64);
        },
        run.signal,
      )
        .catch(() => {
          if (run.current()) store.dispatch({ type: 'sentenceAudio', index: 0, ok: false });
        })
        .finally(() => {
          if (!run.current()) return;
          store.dispatch({ type: 'speechFinished' });
          if (!player.busy) store.dispatch({ type: 'speaking', index: null });
        });
    },
    [sessionId, player, replays, store, silence],
  );

  const unlockSound = useCallback(() => void player.unlock(), [player]);

  return { player, ownTurn, beginTurn, silence, speak, unlockSound };
}
