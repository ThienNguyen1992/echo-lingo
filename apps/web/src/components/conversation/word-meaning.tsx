'use client';

import { ReportWord } from '@echo-lingo/contracts';
import { useMutation, useQuery } from '@tanstack/react-query';
import type { UseQueryResult } from '@tanstack/react-query';
import { BookmarkPlus, Check, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { KeyboardEvent } from 'react';
import { z } from 'zod';

import { WordSpeaker } from '@/components/topics/word-speaker';
import { apiAuthed, ApiError } from '@/lib/api-client';
import { conversationErrorText } from '@/lib/conversation/messages';
import { tappableWords } from '@/lib/conversation/words';

const JSON_POST = { method: 'POST', headers: { 'content-type': 'application/json' } };

/**
 * A partner's text whose English words open their meaning. Tab stops once per text, not at every
 * word; the left and right arrows walk through the words of the message.
 */
export function TappableText({ text, onWord }: { text: string; onWord: (word: string) => void }) {
  const pieces = tappableWords(text);
  const first = pieces.findIndex((piece) => piece.word);
  return pieces.map((piece, index) =>
    piece.word ? (
      <button
        key={index}
        type="button"
        data-word
        tabIndex={index === first ? 0 : -1}
        title="Xem nghĩa"
        onClick={() => onWord(piece.text)}
        onKeyDown={walkWords}
        className="cursor-pointer select-text rounded decoration-dotted underline-offset-4 hover:bg-primary/15 hover:underline"
      >
        {piece.text}
      </button>
    ) : (
      piece.text
    ),
  );
}

function walkWords(event: KeyboardEvent<HTMLButtonElement>) {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
  if (!step) return;
  event.preventDefault();
  const words = [
    ...(event.currentTarget.closest('p')?.querySelectorAll<HTMLElement>('[data-word]') ?? []),
  ];
  words[words.indexOf(event.currentTarget) + step]?.focus();
}

/** Under the message: what the tapped word means there, how it sounds, and keeping it for review. */
export function WordMeaningCard({
  sessionId,
  messageId,
  word,
  onClose,
}: {
  sessionId: string;
  messageId: string;
  word: string;
  onClose: () => void;
}) {
  const meaning = useQuery({
    queryKey: ['word-meaning', messageId, word],
    queryFn: () =>
      apiAuthed(`/api/sessions/${sessionId}/messages/${messageId}/word-meaning`, ReportWord, {
        ...JSON_POST,
        body: JSON.stringify({ word }),
      }),
    staleTime: Infinity,
    retry: false,
  });
  const phrase = meaning.data?.phrase ?? word;
  // Under the newest message the card would open below the visible part of the list.
  const card = useRef<HTMLElement>(null);
  useEffect(() => {
    card.current?.scrollIntoView({ block: 'nearest' });
  }, [meaning.status]);
  return (
    <section
      ref={card}
      aria-label={`Nghĩa của từ ${word}`}
      className="flex max-w-[85%] flex-col gap-1 rounded-lg border bg-card px-3 py-2 text-sm"
    >
      <div className="flex items-center gap-1">
        <strong lang="en">{phrase}</strong>
        <WordSpeaker key={phrase} word={phrase} />
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng nghĩa của từ"
          className="ml-auto rounded-lg p-1 text-muted-foreground hover:bg-accent"
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
      <MeaningText meaning={meaning} />
      {meaning.data && (
        <>
          <SaveWord sessionId={sessionId} word={meaning.data} />
          <p className="text-xs text-muted-foreground">Nghĩa do AI viết, có thể sai.</p>
        </>
      )}
    </section>
  );
}

function MeaningText({ meaning }: { meaning: UseQueryResult<ReportWord> }) {
  return (
    <div aria-live="polite">
      {meaning.isFetching && <p className="text-muted-foreground">Đang tra nghĩa…</p>}
      {meaning.data && (
        <>
          <p>{meaning.data.meaningVi}</p>
          <p lang="en" className="text-muted-foreground">
            {meaning.data.example}
          </p>
        </>
      )}
      {meaning.isError && !meaning.isFetching && (
        <p className="text-muted-foreground">
          {errorText(meaning.error)}{' '}
          <button type="button" onClick={() => void meaning.refetch()} className="underline">
            Thử lại
          </button>
        </p>
      )}
    </div>
  );
}

function SaveWord({ sessionId, word }: { sessionId: string; word: ReportWord }) {
  const save = useMutation({
    mutationFn: () =>
      apiAuthed(`/api/sessions/${sessionId}/saved-words`, z.undefined(), {
        ...JSON_POST,
        body: JSON.stringify(word),
      }),
  });
  const Icon = save.isSuccess ? Check : BookmarkPlus;
  return (
    <div aria-live="polite" className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => save.mutate()}
        disabled={save.isPending || save.isSuccess}
        className="flex items-center gap-1.5 rounded-lg border px-2 py-1 text-xs font-medium hover:bg-accent disabled:opacity-60"
      >
        <Icon className="size-3.5" aria-hidden />
        {save.isSuccess ? 'Đã lưu vào Ôn tập' : 'Lưu vào Ôn tập'}
      </button>
      {save.isError && (
        <span className="text-xs text-muted-foreground">{errorText(save.error)}</span>
      )}
    </div>
  );
}

function errorText(error: Error): string {
  return conversationErrorText((error instanceof ApiError && error.body?.code) || '');
}
