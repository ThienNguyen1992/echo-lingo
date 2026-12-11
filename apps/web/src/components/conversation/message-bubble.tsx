import type { MessageAuthor, MessageState } from '@echo-lingo/contracts';
import { VolumeX } from 'lucide-react';

import { ListenAgain } from '@/components/conversation/listen-again';
import type { SpokenSentence } from '@/lib/conversation/conversation-store';
import {
  NO_AUDIO_LABEL,
  PARTNER_NAME,
  segmentBySentences,
  STOPPED_LABEL,
} from '@/lib/conversation/messages';
import { cn } from '@/lib/utils';

interface MessageBubbleProps {
  author: MessageAuthor;
  content: string;
  /** ISO time; absent while the reply is being written. */
  createdAt?: string;
  /** The reply is still being written. */
  live?: boolean;
  /** `stopped`: cut short by Dừng or a failure (shown with a badge). */
  state?: MessageState;
  /** The sentences of this reply as they are spoken (feature 004): each can be highlighted. */
  sentences?: SpokenSentence[];
  /** Index of the sentence heard now, or null. */
  speaking?: number | null;
  /** "Listen again" on a stored partner reply (T077); absent = no control. */
  onListenAgain?: () => void;
  listenDisabled?: boolean;
}

const timeFormat = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit' });

/** T039: one message. Plain text only — never rendered as HTML or Markdown. */
export function MessageBubble({
  author,
  content,
  createdAt,
  live = false,
  state = 'complete',
  sentences,
  speaking = null,
  onListenAgain,
  listenDisabled,
}: MessageBubbleProps) {
  const learner = author === 'learner';
  return (
    <li
      className={cn('flex flex-col gap-1', learner ? 'items-end' : 'items-start')}
      aria-label={learner ? 'Bạn' : PARTNER_NAME}
      data-author={author}
    >
      <p
        className={cn(
          'max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2 text-sm',
          learner ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground',
        )}
      >
        <BubbleText content={content} sentences={sentences} speaking={speaking} />
        {live && (
          <span className="ml-0.5 inline-block animate-pulse" aria-hidden>
            ▍
          </span>
        )}
      </p>
      <BubbleMeta
        show={!learner && !live}
        state={state}
        createdAt={createdAt}
        onListenAgain={onListenAgain}
        listenDisabled={listenDisabled}
      />
    </li>
  );
}

/** Under a bubble: the "stopped" badge, "listen again" on a stored partner reply, the time. */
function BubbleMeta({
  show,
  state,
  createdAt,
  onListenAgain,
  listenDisabled,
}: {
  show: boolean;
  state: MessageState;
  createdAt?: string;
  onListenAgain?: () => void;
  listenDisabled?: boolean;
}) {
  return (
    <div className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
      {state === 'stopped' && (
        <span className="rounded border px-1.5 py-0.5" data-testid="stopped-badge">
          {STOPPED_LABEL}
        </span>
      )}
      {show && onListenAgain && <ListenAgain onListen={onListenAgain} disabled={listenDisabled} />}
      {createdAt && <time dateTime={createdAt}>{timeFormat.format(new Date(createdAt))}</time>}
    </div>
  );
}

/** The words of a message: plain, or cut into the sentences being spoken. */
function BubbleText({
  content,
  sentences,
  speaking,
}: {
  content: string;
  sentences?: SpokenSentence[];
  speaking: number | null;
}) {
  if (!sentences || sentences.length === 0) return <>{content}</>;
  const segments = segmentBySentences(
    content,
    sentences.map((sentence) => sentence.text),
  );
  return (
    <>
      {segments.map((segment, position) => (
        <Segment
          key={position}
          text={segment.text}
          heard={segment.index !== null && segment.index === speaking}
          silent={segment.index !== null && sentences[segment.index]?.audio === 'none'}
          sentence={segment.index !== null}
        />
      ))}
    </>
  );
}

/** A piece of a spoken reply: highlighted while it is heard, marked when it has no audio. */
function Segment({
  text,
  heard,
  silent,
  sentence,
}: {
  text: string;
  heard: boolean;
  silent: boolean;
  sentence: boolean;
}) {
  if (!sentence) return <>{text}</>;
  return (
    <>
      <span
        data-speaking={heard}
        className={cn('rounded px-0.5 transition-colors', heard && 'bg-primary/25')}
      >
        {text}
      </span>
      {silent && (
        <VolumeX
          className="mx-0.5 inline size-3.5 text-muted-foreground"
          role="img"
          aria-label={NO_AUDIO_LABEL}
          data-testid="no-audio-mark"
        />
      )}
    </>
  );
}
