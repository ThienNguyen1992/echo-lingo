'use client';

import { Play } from 'lucide-react';

import { Composer } from '@/components/conversation/composer';
import { ReplyHintPanel } from '@/components/conversation/reply-hint';
import { SpeakButton } from '@/components/conversation/speak-button';
import { PhotoUpload } from '@/components/images/upload-button';
import type { ConversationState, SessionEndSummary } from '@/lib/conversation/conversation-store';
import {
  conversationErrorText,
  endedSummary,
  PLAY_REPLY_LABEL,
  REPLYING_LABEL,
  VOICE_UNAVAILABLE_NOTE,
} from '@/lib/conversation/messages';
import type { ConversationSocket } from '@/lib/conversation/use-conversation-socket';

/** The error notice, then the composer — or the summary once the conversation has ended. */
export function ChatFooter({
  socket: {
    state,
    send,
    sendAudio,
    sendPhoto,
    stop,
    interrupt,
    dismissError,
    unlockSound,
    dismissVoiceNote,
  },
  sessionId,
  ended,
  imageTalk,
  onRecordingChange,
}: {
  socket: ConversationSocket;
  sessionId: string;
  ended: SessionEndSummary | null;
  imageTalk: boolean;
  onRecordingChange: (recording: boolean) => void;
}) {
  const hint =
    state.status === 'connecting'
      ? 'Đang kết nối…'
      : state.status === 'replying'
        ? REPLYING_LABEL
        : undefined;

  return (
    <>
      <FooterNotices
        state={state}
        onDismissError={dismissError}
        onUnlockSound={unlockSound}
        onDismissVoiceNote={dismissVoiceNote}
      />
      {ended ? (
        <p role="status" className="border-t pt-3 text-sm text-muted-foreground">
          {endedSummary(ended.durationSec, ended.turnCount, ended.targetWords)}
        </p>
      ) : (
        <>
          {replyHintFor(state, sessionId, imageTalk)}
          <Composer
            disabled={state.status !== 'ready' || state.ending}
            disabledHint={hint}
            onSend={send}
            onStop={state.status === 'replying' ? stop : undefined}
            stopping={state.stopping}
            attach={
              <PhotoUpload
                sessionId={sessionId}
                disabled={state.status !== 'ready' || state.ending}
                onSend={sendPhoto}
              />
            }
            speak={
              <SpeakButton
                // While the partner answers the button stays usable: pressing it cuts in (FR-018).
                disabled={state.status === 'connecting' || state.status === 'error' || state.ending}
                connected={!state.reconnecting && state.status !== 'connecting'}
                onRecorded={(audio, mime) => sendAudio(audio, mime)}
                onInterrupt={interrupt}
                onRecordingChange={onRecordingChange}
              />
            }
          />
        </>
      )}
    </>
  );
}

/** The help for answering the partner's newest message; the next message starts it over. */
function replyHintFor(state: ConversationState, sessionId: string, imageTalk: boolean) {
  const last = state.messages.at(-1);
  // The hint cannot see a picture, so an Image talk has none.
  if (imageTalk || last?.author !== 'partner') return null;
  return (
    <ReplyHintPanel
      key={last.seq}
      sessionId={sessionId}
      disabled={state.status !== 'ready' || state.ending}
    />
  );
}

/** Above the composer: the error, the play control for blocked sound, the voice note. */
function FooterNotices({
  state,
  onDismissError,
  onUnlockSound,
  onDismissVoiceNote,
}: {
  state: ConversationState;
  onDismissError: () => void;
  onUnlockSound: () => void;
  onDismissVoiceNote: () => void;
}) {
  return (
    <>
      {state.error && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-lg border bg-card px-3 py-2 text-sm"
        >
          <span>{conversationErrorText(state.error)}</span>
          <button type="button" onClick={onDismissError} className="text-xs underline">
            Đóng
          </button>
        </div>
      )}
      {state.soundBlocked && (
        <button
          type="button"
          onClick={onUnlockSound}
          className="flex items-center justify-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm font-medium hover:bg-accent"
        >
          <Play className="size-4" aria-hidden />
          {PLAY_REPLY_LABEL}
        </button>
      )}
      {state.voiceNote === 'show' && (
        <div
          role="status"
          className="flex items-center justify-between rounded-lg border bg-card px-3 py-2 text-sm text-muted-foreground"
        >
          <span>{VOICE_UNAVAILABLE_NOTE}</span>
          <button type="button" onClick={onDismissVoiceNote} className="text-xs underline">
            Đóng
          </button>
        </div>
      )}
    </>
  );
}
