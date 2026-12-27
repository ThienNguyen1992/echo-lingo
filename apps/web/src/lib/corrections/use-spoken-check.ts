'use client';

import { CUSTOM_SENTENCE_MAX_LENGTH } from '@echo-lingo/contracts';
import type { Message } from '@echo-lingo/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useAuth } from '@/lib/auth/auth-provider';
import { sayAgain } from '@/lib/corrections/say-again';
import { unclearWords } from '@/lib/corrections/spoken-check';
import type { UnclearWord } from '@/lib/corrections/spoken-check';
import { MAX_RECORD_SECONDS } from '@/lib/pronunciation/labels';

/** The unclear words of the messages spoken on this page, by message id. */
export type SpokenChecks = Readonly<Record<string, readonly UnclearWord[]>>;

/** The scorer takes a sentence, not a story: longer speech gets no pronunciation note. */
function canBeScored({ content, audioDurationMs }: Message): boolean {
  return (
    content.length <= CUSTOM_SENTENCE_MAX_LENGTH &&
    (audioDurationMs ?? 0) <= MAX_RECORD_SECONDS * 1000
  );
}

/**
 * Accuracy First also covers pronunciation: the recording just sent is scored against the words that
 * were recognised, next to the reply and never in its way. Nothing is stored, so a reload shows none.
 */
export function useSpokenCheck(messages: readonly Message[]) {
  const { user } = useAuth();
  const wanted = user?.profile.correctionMode === 'accuracy_first';
  const sent = useRef<{ audio: Blob; before: readonly Message[] } | null>(null);
  const [spokenChecks, setChecks] = useState<SpokenChecks>({});

  /** Call it with a recording as it is sent: the next spoken message of the learner is its text. */
  const keepForCheck = useCallback((audio: Blob, before: readonly Message[]) => {
    sent.current = { audio, before };
  }, []);

  useEffect(() => {
    const waiting = sent.current;
    if (!waiting) return;
    const message = messages.find(
      (m) =>
        m.author === 'learner' &&
        m.audioDurationMs !== null &&
        !waiting.before.some((old) => old.id === m.id),
    );
    if (!message) return;
    sent.current = null;
    if (!wanted || !canBeScored(message)) return;
    sayAgain(waiting.audio, message.content)
      .then((result) => {
        const words = unclearWords(result);
        if (words) setChecks((checks) => ({ ...checks, [message.id]: words }));
      })
      // An extra: a busy or missing scorer must not put an error in the conversation.
      .catch(() => undefined);
  }, [messages, wanted]);

  return { keepForCheck, spokenChecks };
}
