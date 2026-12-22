'use client';

import { MC_WRAP_UP_RESERVE_SEC } from '@echo-lingo/contracts';
import { useEffect, useRef } from 'react';

import type { ConversationSocket } from '../conversation/use-conversation-socket';

import { hostTurnKey, shouldAskHost } from './host-turn';
import type { HostAsk } from './host-turn';
import { localHostTurnDue } from './stage-copy';

/**
 * Feature 009 (US2): when the plan says the host's turn is due (the last minute began, or the feedback
 * was given) and the learner has said nothing for 4 s while nothing is being said, ask the host to speak,
 * once per state of the plan. The service decides with its own clock whether it is really due.
 */
export function useHostTurn({ state, askHost }: Pick<ConversationSocket, 'state' | 'askHost'>) {
  const asked = useRef<HostAsk | null>(null);
  const quietSince = useRef<number | null>(null);
  const { plan, planSkew, status, speech, ended, ending, reconnecting } = state;
  // Quiet = ready, connected, and no sentence is being heard (the first sentence has index 0).
  const quiet =
    status === 'ready' &&
    !ending &&
    !reconnecting &&
    (speech?.speaking ?? null) === null &&
    !state.pending;
  const done = ended !== null;

  useEffect(() => {
    quietSince.current = quiet ? (quietSince.current ?? Date.now()) : null;
  }, [quiet]);

  useEffect(() => {
    if (!plan || done) return;
    const timer = setInterval(() => {
      const now = Date.now();
      const due = localHostTurnDue(plan, MC_WRAP_UP_RESERVE_SEC, planSkew, now);
      if (!due) return;
      const key = hostTurnKey(plan, due);
      const ask = shouldAskHost({
        due,
        key,
        ended: false,
        quiet,
        quietMs: quietSince.current === null ? 0 : now - quietSince.current,
        asked: asked.current,
        now,
      });
      if (!ask) return;
      asked.current = { key, at: now };
      askHost();
    }, 1000);
    return () => clearInterval(timer);
  }, [plan, planSkew, quiet, done, askHost]);
}
