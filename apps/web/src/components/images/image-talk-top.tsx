'use client';

import { useEffect, useState } from 'react';

import { ImageTalkBar } from '@/components/images/image-talk-bar';
import type { ConversationSocket } from '@/lib/conversation/use-conversation-socket';
import { ANOTHER_REQUEST } from '@/lib/images/another';
import { currentStep, pinnedPictures, shownStep } from '@/lib/images/steps';

/**
 * T052 (feature 007, US2): the top of an Image talk, fed by the conversation. After **Sang bước tiếp** the
 * indicator moves at once, while the partner is still writing its question (FR-018); once the reply is
 * stored the stored step is shown again.
 */
export function ImageTalkTop({ socket, ended }: { socket: ConversationSocket; ended: boolean }) {
  const { state, send, advanceStep } = socket;
  const [jumpedFrom, setJumpedFrom] = useState<number | null>(null);
  const replying = state.status === 'replying';
  useEffect(() => {
    if (state.status === 'ready') setJumpedFrom(null);
  }, [state.status]);
  const stored = currentStep(state.messages) ?? 1;
  return (
    <ImageTalkBar
      step={shownStep(stored, jumpedFrom as typeof stored | null, replying)}
      status={state.status}
      ended={ended}
      pinned={pinnedPictures(state.messages, state.liveImages).cards}
      onAnother={() => send(ANOTHER_REQUEST)}
      onAdvance={() => {
        setJumpedFrom(stored);
        advanceStep();
      }}
    />
  );
}
