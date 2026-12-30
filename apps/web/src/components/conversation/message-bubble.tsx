import { UPLOAD_PLACEHOLDER } from '@echo-lingo/contracts';
import type {
  Correction,
  ImageCard,
  MessageAuthor,
  MessageState,
  VideoCard,
} from '@echo-lingo/contracts';
import { Volume2, VolumeX } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { ListenAgain } from '@/components/conversation/listen-again';
import { TappableText, WordMeaningCard } from '@/components/conversation/word-meaning';
import { CorrectionCard } from '@/components/corrections/correction-card';
import { DoubtNote } from '@/components/corrections/doubt-note';
import { SpokenCheckCard } from '@/components/corrections/spoken-check-card';
import { AnotherImageButton } from '@/components/images/another-image-button';
import { ImageCards } from '@/components/images/image-cards';
import { VideoCards } from '@/components/videos/video-cards';
import type { SpokenSentence } from '@/lib/conversation/conversation-store';
import {
  NO_AUDIO_LABEL,
  PARTNER_NAME,
  segmentBySentences,
  STOPPED_LABEL,
} from '@/lib/conversation/messages';
import { hiddenLine } from '@/lib/corrections/cards';
import type { UnclearWord } from '@/lib/corrections/spoken-check';
import { cn } from '@/lib/utils';
import { showsText } from '@/lib/voice/device-settings';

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
  /** The play control of the learner's own kept recording (T094); absent = none. */
  ownVoice?: ReactNode;
  /** Subtitles on this device (FR-022); off hides the partner's text, never the learner's. */
  subtitles?: boolean;
  /** Feature 012: the correction cards of a learner message, shown under it. */
  corrections?: readonly Correction[];
  /** Accuracy First: the words of this spoken message to say more clearly; absent = not checked. */
  unclearWords?: readonly UnclearWord[];
  /** The session the cards belong to: with it a card can be marked "not a mistake". */
  sessionId?: string;
  /** How many more mistakes of this message were saved without a card (FR-014). */
  hiddenCount?: number;
  /** Accuracy First: words of this message that may be wrong. */
  doubts?: readonly string[];
  /** Feature 006: the video cards under a partner message. */
  videos?: readonly VideoCard[];
  /** Feature 007: the picture cards under a partner message. */
  images?: readonly ImageCard[];
  /** Feature 007: **Ảnh khác** under this message (only the newest one with pictures gets it). */
  anotherPicture?: { onAnother: () => void; disabled: boolean };
  /** The stored message id, for the cards (absent while the reply is being written). */
  messageId?: string;
  /** Feature 006: the learner watched a card's video (the end of it, or "Đã xem xong"). */
  onVideoWatched?: (messageId: string, videoId: string) => void;
}

const timeFormat = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit' });

const BUBBLE_ALIGN: Record<MessageAuthor, { className: string; label: string }> = {
  learner: { className: 'items-end', label: 'Bạn' },
  partner: { className: 'items-start', label: PARTNER_NAME },
};

/** T039: one message. Plain text only — never rendered as HTML or Markdown. */
export function MessageBubble(props: MessageBubbleProps) {
  const { author, content, live = false, state = 'complete', subtitles = true } = props;
  const learner = author === 'learner';
  const align = BUBBLE_ALIGN[author];
  // "Hiện chữ" on one hidden reply shows just that one (T082); the toggle shows all of them.
  const [revealed, setRevealed] = useState(false);
  const hidden = !showsText(author, subtitles) && !revealed;
  return (
    <li
      // Only a message being written or sent slides in: its stored copy, and old messages, just appear.
      className={cn('flex flex-col gap-1', align.className, !props.createdAt && 'rise-in')}
      aria-label={align.label}
      data-author={author}
    >
      {!(learner && content === UPLOAD_PLACEHOLDER) && (
        <BubbleBody
          author={author}
          content={content}
          live={live}
          hidden={hidden}
          sentences={props.sentences}
          speaking={props.speaking ?? null}
          onShow={() => setRevealed(true)}
          sessionId={props.sessionId}
          messageId={props.messageId}
        />
      )}
      <BubbleMeta
        show={!learner && !live}
        state={state}
        createdAt={props.createdAt}
        onListenAgain={props.onListenAgain}
        listenDisabled={props.listenDisabled}
        ownVoice={props.ownVoice}
      />
      <MessagePictures images={props.images} another={props.anotherPicture} />
      <VideoCards
        cards={props.videos}
        messageId={props.messageId}
        onWatched={props.onVideoWatched}
      />
      <LearnerCards
        learner={learner}
        cards={props.corrections}
        sessionId={props.sessionId}
        hiddenCount={props.hiddenCount}
        doubts={props.doubts}
        unclearWords={props.unclearWords}
      />
    </li>
  );
}

/** Feature 007: the picture cards of a message and, under the newest ones, **Ảnh khác**. */
function MessagePictures({
  images,
  another,
}: {
  images?: readonly ImageCard[];
  another?: MessageBubbleProps['anotherPicture'];
}) {
  return (
    <>
      <ImageCards cards={images} />
      {another && <AnotherImageButton onAnother={another.onAnother} disabled={another.disabled} />}
    </>
  );
}

/** Only a stored partner message has words to look up. */
function tappableIds(author: MessageAuthor, sessionId?: string, messageId?: string) {
  return author === 'partner' && sessionId && messageId ? { sessionId, messageId } : null;
}

/**
 * The bubble itself: the text (cut into sentences when spoken) and the meaning of the word tapped in it,
 * or the stand-in while hidden.
 */
function BubbleBody({
  author,
  content,
  live,
  hidden,
  sentences,
  speaking,
  onShow,
  sessionId,
  messageId,
}: {
  author: MessageAuthor;
  content: string;
  live: boolean;
  hidden: boolean;
  sentences?: SpokenSentence[];
  speaking: number | null;
  onShow: () => void;
  sessionId?: string;
  messageId?: string;
}) {
  const [word, setWord] = useState<string | null>(null);
  if (hidden) {
    return <HiddenText speaking={speaking !== null} live={live} onShow={onShow} />;
  }
  const ids = !live && tappableIds(author, sessionId, messageId);
  return (
    <>
      <p
        className={cn(
          'max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2 text-sm',
          author === 'learner' ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground',
        )}
      >
        <BubbleText
          content={content}
          sentences={sentences}
          speaking={speaking}
          onWord={ids ? setWord : undefined}
        />
        {live && (content ? <Cursor /> : <TypingDots />)}
      </p>
      {ids && word && (
        <WordMeaningCard key={word} {...ids} word={word} onClose={() => setWord(null)} />
      )}
    </>
  );
}

function Cursor() {
  return (
    <span className="ml-0.5 inline-block animate-pulse" aria-hidden>
      ▍
    </span>
  );
}

/** The partner has started to answer but no word has come yet. */
function TypingDots() {
  return (
    <span role="img" aria-label="Đang trả lời" className="flex h-5 items-center gap-1">
      {[0, 150, 300].map((delay) => (
        <span
          key={delay}
          className="dot-bounce size-1.5 rounded-full bg-muted-foreground"
          style={{ animationDelay: `${delay}ms` }}
        />
      ))}
    </span>
  );
}

/**
 * T082: what stands in for the text of a partner reply while subtitles are off. The reply is still
 * tracked (it shows whether the voice is being heard), and "Hiện chữ" shows the text again.
 */
function HiddenText({
  speaking,
  live,
  onShow,
}: {
  speaking: boolean;
  live: boolean;
  onShow: () => void;
}) {
  return (
    <p
      className="flex max-w-[85%] items-center gap-2 rounded-2xl bg-muted px-4 py-2 text-sm text-muted-foreground"
      data-testid="hidden-text"
      data-hidden-speaking={speaking}
    >
      <Volume2 className={cn('size-4', (speaking || live) && 'animate-pulse')} aria-hidden />
      <span>{speaking || live ? 'Đang nói…' : 'Chữ đang ẩn'}</span>
      <button
        type="button"
        onClick={onShow}
        className="rounded border px-1.5 py-0.5 text-xs hover:bg-accent"
      >
        Hiện chữ
      </button>
    </p>
  );
}

/** Under a bubble: the "stopped" badge, "listen again" on a stored partner reply, the time. */
function BubbleMeta({
  show,
  state,
  createdAt,
  onListenAgain,
  listenDisabled,
  ownVoice,
}: {
  show: boolean;
  state: MessageState;
  createdAt?: string;
  onListenAgain?: () => void;
  listenDisabled?: boolean;
  ownVoice?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
      {state === 'stopped' && (
        <span className="rounded border px-1.5 py-0.5" data-testid="stopped-badge">
          {STOPPED_LABEL}
        </span>
      )}
      {ownVoice}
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
  onWord,
}: {
  content: string;
  sentences?: SpokenSentence[];
  speaking: number | null;
  onWord?: (word: string) => void;
}) {
  const show = (text: string) => (onWord ? <TappableText text={text} onWord={onWord} /> : text);
  if (!sentences || sentences.length === 0) return <>{show(content)}</>;
  const segments = segmentBySentences(
    content,
    sentences.map((sentence) => sentence.text),
  );
  return (
    <>
      {segments.map((segment, position) => (
        <Segment
          key={position}
          text={show(segment.text)}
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
  text: ReactNode;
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

/** Feature 012: the correction cards under the learner's own message (never under the partner's). */
function LearnerCards({
  learner,
  cards = [],
  sessionId,
  hiddenCount = 0,
  doubts = [],
  unclearWords,
}: {
  learner: boolean;
  cards?: readonly Correction[];
  sessionId?: string;
  hiddenCount?: number;
  doubts?: readonly string[];
  unclearWords?: readonly UnclearWord[];
}) {
  if (!learner) return null;
  const line = hiddenLine(hiddenCount);
  return (
    <>
      {cards.map((card) => (
        <CorrectionCard key={card.id} card={card} sessionId={sessionId} />
      ))}
      {line && cards.length > 0 && (
        <p data-testid="hidden-cards" className="text-xs text-muted-foreground">
          {line}
        </p>
      )}
      <DoubtNote doubts={doubts} />
      {unclearWords && <SpokenCheckCard words={unclearWords} />}
    </>
  );
}
