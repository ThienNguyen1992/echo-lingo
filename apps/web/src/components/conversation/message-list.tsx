'use client';

import { useEffect, useRef } from 'react';

import { MessageBubble } from '@/components/conversation/message-bubble';
import { OwnVoicePlayer } from '@/components/conversation/own-voice-player';
import { RepeatNotice } from '@/components/conversation/repeat-notice';
import type { ConversationState } from '@/lib/conversation/conversation-store';
import { PARTNER_NAME } from '@/lib/conversation/messages';
import type { ConversationSocket } from '@/lib/conversation/use-conversation-socket';
import { ANOTHER_REQUEST, anotherDisabled, latestPictureMessageId } from '@/lib/images/another';
import { pinnedPictures } from '@/lib/images/steps';
import { RECOGNISING_LABEL } from '@/lib/voice/mic-errors';

/** The spoken sentences and the one heard now, for the message being spoken (null = the live reply). */
function spokenOf(speech: ConversationState['speech'], messageId: string | null) {
  if (speech?.messageId !== messageId) return { sentences: undefined, speaking: null };
  return { sentences: speech.sentences, speaking: speech.speaking };
}

/** Feature 007: **Ảnh khác** for the newest message that has pictures; it waits for a running reply. */
function anotherPictureFor(offered: boolean, { state, send }: ConversationSocket) {
  if (!offered) return undefined;
  return {
    onAnother: () => send(ANOTHER_REQUEST),
    disabled: anotherDisabled(state.status, state.ended !== null),
  };
}

/** The key the reply gets once stored: it keeps its bubble, with the picture or video open in it. */
function liveKey(messages: ConversationState['messages']): string {
  return `partner-${(messages.at(-1)?.seq ?? 0) + 1}`;
}

/** The messages so far, the reply being written and what the learner just sent; follows the newest one. */
export function MessageList({
  socket,
  subtitles,
  sessionId,
  imageTalk,
}: {
  socket: ConversationSocket;
  sessionId: string;
  subtitles: boolean;
  imageTalk: boolean;
}) {
  const { state, speak: onListen, videoWatched: onVideoWatched } = socket;
  const anotherFor = imageTalk ? null : latestPictureMessageId(state.messages);
  // In an Image talk the newest picture is pinned on top, so it is not shown again under its message.
  const pinnedId = imageTalk ? pinnedPictures(state.messages, state.liveImages).id : null;
  const { speech } = state;
  const bottom = useRef<HTMLLIElement>(null);

  useEffect(() => {
    bottom.current?.scrollIntoView?.({ block: 'end' });
  }, [state.messages.length, state.live, state.pending, state.repeat]);

  return (
    <ol aria-label="Tin nhắn" className="flex min-h-28 flex-1 flex-col gap-3 overflow-y-auto pr-1">
      {state.messages.length === 0 && state.live === null && (
        <li className="text-sm text-muted-foreground">
          {PARTNER_NAME} chưa kịp chào. Bạn hãy bắt đầu trước nhé!
        </li>
      )}
      {[
        ...state.messages.map((message) => (
          <MessageBubble
            key={`${message.author}-${message.seq}`}
            author={message.author}
            content={message.content}
            createdAt={message.createdAt}
            state={message.state}
            {...spokenOf(speech, message.id)}
            onListenAgain={() => onListen(message.id)}
            listenDisabled={state.status !== 'ready'}
            subtitles={subtitles}
            corrections={message.corrections}
            unclearWords={socket.spokenChecks[message.id]}
            videos={message.videos}
            images={message.id === pinnedId ? undefined : message.images}
            anotherPicture={anotherPictureFor(message.id === anotherFor, socket)}
            messageId={message.id}
            onVideoWatched={onVideoWatched}
            sessionId={sessionId}
            hiddenCount={state.hiddenCards[message.id] ?? 0}
            doubts={state.doubts[message.id]}
            ownVoice={
              message.hasRecording ? (
                <OwnVoicePlayer sessionId={sessionId} messageId={message.id} />
              ) : undefined
            }
          />
        )),
        state.live !== null && (
          <MessageBubble
            key={liveKey(state.messages)}
            author="partner"
            content={state.live}
            live
            videos={state.liveVideos}
            images={imageTalk ? undefined : state.liveImages}
            {...spokenOf(speech, null)}
            subtitles={subtitles}
          />
        ),
      ]}
      {state.pending && (
        <MessageBubble
          author="learner"
          content={state.pending.text ?? RECOGNISING_LABEL}
          live={state.pending.text === null}
        />
      )}
      {state.repeat && <RepeatNotice notice={state.repeat} />}
      <li ref={bottom} aria-hidden />
    </ol>
  );
}
