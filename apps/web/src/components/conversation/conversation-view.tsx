'use client';

import { SessionDetail } from '@echo-lingo/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';

import { Composer } from '@/components/conversation/composer';
import { ConnectionBanner } from '@/components/conversation/connection-banner';
import { EndConversationButton } from '@/components/conversation/end-dialog';
import { MessageBubble } from '@/components/conversation/message-bubble';
import { SpeakButton } from '@/components/conversation/speak-button';
import { apiAuthed, ApiError } from '@/lib/api-client';
import type { ConversationState, SessionEndSummary } from '@/lib/conversation/conversation-store';
import {
  conversationErrorText,
  endedSummary,
  PARTNER_NAME,
  REPLYING_LABEL,
} from '@/lib/conversation/messages';
import { useConversationSocket } from '@/lib/conversation/use-conversation-socket';
import type { ConversationSocket } from '@/lib/conversation/use-conversation-socket';
import { RECOGNISING_LABEL } from '@/lib/voice/mic-errors';

/** T041: the conversation screen — loads the stored messages, then chats over the socket. */
export function ConversationView({ sessionId }: { sessionId: string }) {
  const session = useQuery({
    queryKey: ['session', sessionId],
    queryFn: () => apiAuthed(`/api/sessions/${sessionId}`, SessionDetail),
    retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 2,
    // Never refetched while open (the socket keeps the screen current), but always on arrival:
    // coming back from the history list must show what was said since.
    staleTime: Infinity,
    refetchOnMount: 'always',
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
  const socket = useConversationSocket(sessionId, session.messages);
  const { state, end } = socket;
  const ended = endedOf(state, session);
  const queryClient = useQueryClient();

  // The list and the stored session now say "ended" (the history page shows it at once).
  const justEnded = state.ended !== null;
  useEffect(() => {
    if (!justEnded) return;
    void queryClient.invalidateQueries({ queryKey: ['sessions'] });
    void queryClient.invalidateQueries({ queryKey: ['session', sessionId] });
  }, [justEnded, queryClient, sessionId]);

  return (
    <section className="mx-auto flex h-[calc(100dvh-8rem)] max-w-2xl flex-col gap-3 py-4">
      <PartnerHeader cefrLevel={session.cefrLevel}>
        {!ended && (
          <EndConversationButton
            onConfirm={end}
            ending={state.ending || state.status === 'connecting'}
          />
        )}
      </PartnerHeader>
      {state.reconnecting && !ended && <ConnectionBanner />}
      <MessageList state={state} />
      <ChatFooter socket={socket} ended={ended} />
    </section>
  );
}

/** Ended on the server (loaded) or just now (session:ended): read-only (FR-018). */
function endedOf(state: ConversationState, session: SessionDetail): SessionEndSummary | null {
  if (state.ended) return state.ended;
  if (session.status !== 'ended') return null;
  return { durationSec: session.durationSec ?? 0, turnCount: session.turnCount };
}

function MessageList({ state }: { state: ConversationState }) {
  const bottom = useRef<HTMLLIElement>(null);

  useEffect(() => {
    bottom.current?.scrollIntoView?.({ block: 'end' });
  }, [state.messages.length, state.live, state.pending]);

  return (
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
      {state.pending && (
        <MessageBubble
          author="learner"
          content={state.pending.text ?? RECOGNISING_LABEL}
          live={state.pending.text === null}
        />
      )}
      {state.live !== null && <MessageBubble author="partner" content={state.live} live />}
      <li ref={bottom} aria-hidden />
    </ol>
  );
}

/** The error notice, then the composer — or the summary once the conversation has ended. */
function ChatFooter({
  socket: { state, send, sendAudio, stop, dismissError },
  ended,
}: {
  socket: ConversationSocket;
  ended: SessionEndSummary | null;
}) {
  const hint =
    state.status === 'connecting'
      ? 'Đang kết nối…'
      : state.status === 'replying'
        ? REPLYING_LABEL
        : undefined;

  return (
    <>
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
        <p role="status" className="border-t pt-3 text-sm text-muted-foreground">
          {endedSummary(ended.durationSec, ended.turnCount)}
        </p>
      ) : (
        <Composer
          disabled={state.status !== 'ready' || state.ending}
          disabledHint={hint}
          onSend={send}
          onStop={state.status === 'replying' ? stop : undefined}
          stopping={state.stopping}
          speak={
            <SpeakButton
              disabled={state.status !== 'ready' || state.ending}
              connected={!state.reconnecting && state.status !== 'connecting'}
              onRecorded={(audio, mime) => sendAudio(audio, mime)}
            />
          }
        />
      )}
    </>
  );
}

function PartnerHeader({ cefrLevel, children }: { cefrLevel: string; children?: ReactNode }) {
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
      {children}
    </header>
  );
}
