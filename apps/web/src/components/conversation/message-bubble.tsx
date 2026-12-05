import type { MessageAuthor, MessageState } from '@echo-lingo/contracts';

import { PARTNER_NAME, STOPPED_LABEL } from '@/lib/conversation/messages';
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
}

const timeFormat = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit' });

/** T039: one message. Plain text only — never rendered as HTML or Markdown. */
export function MessageBubble({
  author,
  content,
  createdAt,
  live = false,
  state = 'complete',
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
        {content}
        {live && (
          <span className="ml-0.5 inline-block animate-pulse" aria-hidden>
            ▍
          </span>
        )}
      </p>
      <div className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
        {state === 'stopped' && (
          <span className="rounded border px-1.5 py-0.5" data-testid="stopped-badge">
            {STOPPED_LABEL}
          </span>
        )}
        {createdAt && <time dateTime={createdAt}>{timeFormat.format(new Date(createdAt))}</time>}
      </div>
    </li>
  );
}
