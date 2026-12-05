'use client';

import { SessionDetail } from '@echo-lingo/contracts';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { Composer } from '@/components/conversation/composer';
import { MessageBubble } from '@/components/conversation/message-bubble';
import { apiAuthed, ApiError } from '@/lib/api-client';
import { conversationErrorText, PARTNER_NAME, REPLYING_LABEL } from '@/lib/conversation/messages';
import { useConversationSocket } from '@/lib/conversation/use-conversation-socket';

/** T041: the conversation screen — loads the stored messages, then chats over the socket. */
export function ConversationView({ sessionId }: { sessionId: string }) {
  const session = useQuery({
    queryKey: ['session', sessionId],
    queryFn: () => apiAuthed(`/api/sessions/${sessionId}`, SessionDetail),
    retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 2,
    staleTime: Infinity,
  });

  if (session.isPending) {
    return (
      <p role="status" className="py-6 text-sm text-muted-foreground">
        Đang mở cuộc trò chuyện…
      </p>
    );
  }
  if (session.isError) {
    const code = session.error instanceof ApiError ? session.error.body?.code : undefined;
    return (
      <p role="alert" className="py-6 text-sm text-destructive">
        {conversationErrorText(code ?? 'UPSTREAM_UNAVAILABLE')}
      </p>
    );
  }
  return <Chat sessionId={sessionId} session={session.data} />;
}

function Chat({ sessionId, session }: { sessionId: string; session: SessionDetail }) {
  const { state, send, stop, dismissError } = useConversationSocket(sessionId, session.messages);
  const bottom = useRef<HTMLLIElement>(null);
  const ended = session.status === 'ended';

  useEffect(() => {
    bottom.current?.scrollIntoView?.({ block: 'end' });
  }, [state.messages.length, state.live]);

  const hint =
    state.status === 'connecting'
      ? 'Đang kết nối…'
      : state.status === 'replying'
        ? REPLYING_LABEL
        : undefined;

  return (
    <section className="mx-auto flex h-[calc(100dvh-8rem)] max-w-2xl flex-col gap-3 py-4">
      <PartnerHeader cefrLevel={session.cefrLevel} />

      <ol aria-label="Tin nhắn" className="flex flex-1 flex-col gap-3 overflow-y-auto pr-1">
        {state.messages.length === 0 && state.live === null && (
          <li className="text-sm text-muted-foreground">
            {PARTNER_NAME} chưa kịp chào. Bạn hãy bắt đầu trước nhé!
          </li>
        )}
        {state.messages.map((message) => (
          <MessageBubble
            key={message.id}
            author={message.author}
            content={message.content}
            createdAt={message.createdAt}
            state={message.state}
          />
        ))}
        {state.live !== null && <MessageBubble author="partner" content={state.live} live />}
        <li ref={bottom} aria-hidden />
      </ol>

      {state.error && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-md border px-3 py-2 text-sm"
        >
          <span>{conversationErrorText(state.error)}</span>
          <button type="button" onClick={dismissError} className="text-xs underline">
            Đóng
          </button>
        </div>
      )}

      {ended ? (
        <p className="border-t pt-3 text-sm text-muted-foreground">Cuộc trò chuyện đã kết thúc.</p>
      ) : (
        <Composer
          disabled={state.status !== 'ready'}
          disabledHint={hint}
          onSend={send}
          onStop={state.status === 'replying' ? stop : undefined}
          stopping={state.stopping}
        />
      )}
    </section>
  );
}

function PartnerHeader({ cefrLevel }: { cefrLevel: string }) {
  return (
    <header className="flex items-center gap-3">
      <div
        aria-hidden
        className="flex size-10 items-center justify-center rounded-full bg-muted text-sm font-semibold"
      >
        {PARTNER_NAME[0]}
      </div>
      <div>
        <h1 className="font-semibold">{PARTNER_NAME}</h1>
        <p className="text-xs text-muted-foreground">Trò chuyện tự do · trình độ {cefrLevel}</p>
      </div>
    </header>
  );
}
