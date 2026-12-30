'use client';

import { SessionDetail } from '@echo-lingo/contracts';
import type { PartnerRole } from '@echo-lingo/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import { AvatarPanel } from '@/components/avatar/avatar-panel';
import { ChatFooter } from '@/components/conversation/chat-footer';
import { ConnectionBanner } from '@/components/conversation/connection-banner';
import { EndConversationButton } from '@/components/conversation/end-dialog';
import { GuidedBar } from '@/components/conversation/guided-bar';
import { MessageList } from '@/components/conversation/message-list';
import { RoleBadge } from '@/components/conversation/role-badge';
import { SubtitlesToggle } from '@/components/conversation/subtitles-toggle';
import { VocabularyPanel } from '@/components/conversation/vocabulary-panel';
import { VoiceControls } from '@/components/conversation/voice-controls';
import { VoiceSwitch } from '@/components/conversation/voice-switch';
import { ModeSwitcher } from '@/components/corrections/mode-switcher';
import { ImageTalkTop } from '@/components/images/image-talk-top';
import { PhotoPreviewsProvider } from '@/components/images/photo-previews';
import { apiAuthed, ApiError } from '@/lib/api-client';
import { avatarStateOf, moodOf } from '@/lib/avatar/avatar-state';
import type { AvatarMood, AvatarState } from '@/lib/avatar/avatar-state';
import type { ConversationState, SessionEndSummary } from '@/lib/conversation/conversation-store';
import { conversationErrorText, PARTNER_NAME } from '@/lib/conversation/messages';
import { useConversationSocket } from '@/lib/conversation/use-conversation-socket';
import type { ConversationSocket } from '@/lib/conversation/use-conversation-socket';
import { cn } from '@/lib/utils';
import type { AudioQueuePlayer } from '@/lib/voice/audio-queue-player';
import { takeOpenerToSpeak } from '@/lib/voice/replay';
import { useDeviceSettings } from '@/lib/voice/use-device-settings';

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
  const { partnerVoice, setPartnerVoice, subtitles, setSubtitles } = useDeviceSettings();
  const [recording, setRecording] = useState(false);
  const initialUsedWords = useMemo(() => session.usedWords.map((u) => u.word), [session.usedWords]);
  const socket = useConversationSocket(
    sessionId,
    session.messages,
    partnerVoice,
    initialUsedWords,
    session.plan ?? null,
  );
  const { state, end } = socket;
  const ended = endedOf(state, session);
  const avatar = partnerAvatarOf(state, recording && ended === null);
  useChatEffects({ sessionId, session, socket, partnerVoice });

  const { topic } = session;
  return (
    <section className="flex h-[calc(100dvh-8rem)] w-full flex-col gap-3 py-4">
      <PartnerHeader
        cefrLevel={session.cefrLevel}
        topic={topic}
        role={roleOf(state, session)}
        avatarState={avatar.state}
        mood={avatar.mood}
        player={socket.player}
      >
        <HeaderActions
          partnerVoice={partnerVoice}
          setPartnerVoice={setPartnerVoice}
          subtitles={subtitles}
          setSubtitles={setSubtitles}
          ended={ended !== null}
          ending={state.ending || state.status === 'connecting'}
          onEnd={end}
        />
      </PartnerHeader>
      {state.reconnecting && !ended && <ConnectionBanner />}
      <GuidedBar socket={socket} ended={ended !== null} />
      <ChatBody
        topic={topic}
        socket={socket}
        sessionId={sessionId}
        subtitles={subtitles}
        ended={ended}
        imageTalk={session.mode === 'image'}
        onRecordingChange={setRecording}
      />
    </section>
  );
}

function HeaderActions({
  partnerVoice,
  setPartnerVoice,
  subtitles,
  setSubtitles,
  ended,
  ending,
  onEnd,
}: {
  partnerVoice: boolean;
  setPartnerVoice: (on: boolean) => void;
  subtitles: boolean;
  setSubtitles: (on: boolean) => void;
  ended: boolean;
  ending: boolean;
  onEnd: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ModeSwitcher />
      <VoiceControls />
      <VoiceSwitch on={partnerVoice} onChange={setPartnerVoice} />
      <SubtitlesToggle on={subtitles} onChange={setSubtitles} />
      {!ended && <EndConversationButton onConfirm={onEnd} ending={ending} />}
    </div>
  );
}

function ChatBody({
  topic,
  socket,
  sessionId,
  subtitles,
  ended,
  imageTalk,
  onRecordingChange,
}: {
  topic: SessionDetail['topic'];
  socket: ConversationSocket;
  sessionId: string;
  subtitles: boolean;
  ended: SessionEndSummary | null;
  imageTalk: boolean;
  onRecordingChange: (recording: boolean) => void;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {topic && (
        <VocabularyPanel topic={topic} usedWords={socket.state.usedWords} ended={ended !== null} />
      )}
      <PhotoPreviewsProvider value={socket.photoPreviews}>
        <TalkColumn
          socket={socket}
          sessionId={sessionId}
          subtitles={subtitles}
          ended={ended}
          imageTalk={imageTalk}
          onRecordingChange={onRecordingChange}
        />
      </PhotoPreviewsProvider>
    </div>
  );
}

/** What a conversation does beside showing messages: refresh the lists once ended, speak a new opener. */
function useChatEffects({
  sessionId,
  session,
  socket: { state, speak },
  partnerVoice,
}: {
  sessionId: string;
  session: SessionDetail;
  socket: ConversationSocket;
  partnerVoice: boolean;
}) {
  const queryClient = useQueryClient();
  // The list and the stored session now say "ended" (the history page shows it at once).
  const justEnded = state.ended !== null;
  useEffect(() => {
    if (!justEnded) return;
    void queryClient.invalidateQueries({ queryKey: ['sessions'] });
    void queryClient.invalidateQueries({ queryKey: ['session', sessionId] });
  }, [justEnded, queryClient, sessionId]);

  // A conversation that was just created: its opener is spoken once (T054).
  const opener = session.messages.find((m) => m.author === 'partner')?.id;
  useEffect(() => {
    if (!opener || !partnerVoice || !takeOpenerToSpeak(sessionId)) return;
    speak(opener);
  }, [opener, partnerVoice, sessionId, speak]);
}

/** The messages and the composer; an Image talk has its pinned picture and steps on top (feature 007). */
function TalkColumn({
  socket,
  sessionId,
  subtitles,
  ended,
  imageTalk,
  onRecordingChange,
}: {
  socket: ConversationSocket;
  sessionId: string;
  subtitles: boolean;
  ended: SessionEndSummary | null;
  imageTalk: boolean;
  onRecordingChange: (recording: boolean) => void;
}) {
  return (
    <div
      className={cn(
        'flex min-h-0 flex-1 flex-col gap-3',
        imageTalk && 'lg:grid lg:grid-cols-[2fr_3fr] lg:grid-rows-[minmax(0,1fr)] lg:gap-4',
      )}
    >
      {imageTalk && (
        <div className="lg:overflow-y-auto">
          <ImageTalkTop socket={socket} ended={ended !== null} />
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col gap-3">
        <MessageList
          socket={socket}
          subtitles={subtitles}
          sessionId={sessionId}
          imageTalk={imageTalk}
        />
        <ChatFooter
          socket={socket}
          sessionId={sessionId}
          ended={ended}
          imageTalk={imageTalk}
          onRecordingChange={onRecordingChange}
        />
      </div>
    </div>
  );
}

/** Tính trạng thái và biểu cảm hiện tại của nhân vật AI từ trạng thái cuộc trò chuyện. */
function partnerAvatarOf(
  state: ConversationState,
  recording: boolean,
): { state: AvatarState; mood: AvatarMood } {
  const heard = state.speech?.speaking ?? null;
  const avatarState = avatarStateOf({
    recording,
    replying: state.status === 'replying',
    speaking: heard !== null,
  });
  const sentence = heard === null ? undefined : state.speech?.sentences[heard]?.text;
  return { state: avatarState, mood: avatarState === 'speaking' ? moodOf(sentence) : 'neutral' };
}

/** The partner's role: from the plan as it stands, else as the session list read it (null before the plan existed). */
function roleOf(state: ConversationState, session: SessionDetail): PartnerRole | null {
  return (state.plan ?? session.plan)?.role ?? session.role ?? null;
}

/** Ended on the server (loaded) or just now (session:ended): read-only (FR-018). */
function endedOf(state: ConversationState, session: SessionDetail): SessionEndSummary | null {
  if (state.ended) return state.ended;
  if (session.status !== 'ended') return null;
  return {
    durationSec: session.durationSec ?? 0,
    turnCount: session.turnCount,
    targetWords: session.targetWords ?? null,
  };
}

function PartnerHeader({
  cefrLevel,
  topic,
  role,
  avatarState,
  mood,
  player,
  children,
}: {
  cefrLevel: string;
  topic: SessionDetail['topic'];
  role: PartnerRole | null;
  avatarState: AvatarState;
  mood: AvatarMood;
  player: Pick<AudioQueuePlayer, 'analyser'>;
  children?: ReactNode;
}) {
  return (
    <header>
      <AvatarPanel
        state={avatarState}
        mood={mood}
        role={role}
        category={topic?.category ?? null}
        player={player}
        actions={children}
      >
        <h1 className="flex flex-wrap items-center gap-2 font-semibold">
          {PARTNER_NAME}
          {role && <RoleBadge role={role} />}
        </h1>
        {topic ? (
          <p className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground">{topic.title}</span> · {PARTNER_NAME} là{' '}
            {topic.scenario.partnerRole} · trình độ {cefrLevel}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">Trò chuyện tự do · trình độ {cefrLevel}</p>
        )}
      </AvatarPanel>
    </header>
  );
}
