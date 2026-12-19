'use client';

import type { Message } from '@echo-lingo/contracts';

import { MessageBubble } from '@/components/conversation/message-bubble';
import { REPORT_COPY } from '@/lib/report/copy';

/**
 * Full read-only conversation transcript for the report page (FB-20). Reuses `MessageBubble`
 * with video cards and stock/upload image cards (uploaded photos stay previewless and show only
 * "Ảnh của bạn · không được lưu trên máy chủ"). Never opens a socket connection.
 */
export function ReportTranscript({ messages }: { messages: readonly Message[] }) {
  return (
    <section aria-labelledby="report-transcript-title" className="flex flex-col gap-3">
      <h2 id="report-transcript-title" className="text-xl font-semibold">
        {REPORT_COPY.transcriptHeading}
      </h2>
      {messages.length === 0 ? (
        <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">
          {REPORT_COPY.transcriptEmpty}
        </p>
      ) : (
        <ol
          aria-label={REPORT_COPY.transcriptListLabel}
          data-testid="report-transcript-list"
          className="flex flex-col gap-3 rounded-xl border bg-card/50 p-4"
        >
          {messages.map((message) => (
            <MessageBubble
              key={message.id}
              author={message.author}
              content={message.content}
              createdAt={message.createdAt}
              state={message.state}
              videos={message.videos}
              images={message.images}
              messageId={message.id}
              subtitles
            />
          ))}
        </ol>
      )}
    </section>
  );
}
