'use client';

import type { VideoCard as VideoCardData } from '@echo-lingo/contracts';
import { CircleCheck, ExternalLink, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { playerTitle, VIDEO_COPY } from '@/lib/videos/copy';
import { isVideoId, lengthLabel, watchUrl } from '@/lib/videos/format';
import { createWatchOnce, mayReportWatch } from '@/lib/videos/watch';
import { createPlayer } from '@/lib/videos/youtube-api';

interface VideoCardProps {
  card: VideoCardData;
  /** The stored message the card belongs to; absent while the reply is still being written. */
  messageId?: string;
  /** The learner watched the video: the end of the player, or "Đã xem xong" (once per card). */
  onWatched?: (messageId: string, videoId: string) => void;
}

/**
 * T031, T044 (feature 006, FR-011, FR-018, FR-019): one video card — picture, title, channel, length,
 * "Phát" and "Mở trên YouTube". The player and the YouTube script are created only when "Phát" is
 * pressed, so showing a card loads nothing from the video site but its picture (sent without a
 * referrer). The end of the video, or "Đã xem xong", reports a watch once. Text is shown as plain
 * text, never as HTML.
 */
export function VideoCard({ card, messageId, onWatched }: VideoCardProps) {
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const canPlay = isVideoId(card.videoId) && Boolean(messageId);
  const { canReport, report } = useWatchReport(card, playing, messageId, onWatched);

  return (
    <li className="flex w-full max-w-sm flex-col overflow-hidden rounded-xl border bg-card text-card-foreground">
      {playing ? (
        <PlayerFrame card={card} onEnded={report} onFailed={() => setFailed(true)} />
      ) : (
        // A plain <img>: a remote picture that must not carry a referrer.
        <img
          src={card.thumbnailUrl}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          className="aspect-video w-full bg-muted object-cover"
        />
      )}
      <div className="flex flex-col gap-1 p-3">
        <p className="line-clamp-2 text-sm font-medium">{card.title}</p>
        <p className="text-xs text-muted-foreground">
          {card.channel} · {lengthLabel(card.durationSec)}
        </p>
        {failed && (
          <p role="status" className="text-xs text-muted-foreground">
            {VIDEO_COPY.unplayable}
          </p>
        )}
        <CardActions
          videoId={card.videoId}
          showPlay={!playing && canPlay}
          onPlay={() => setPlaying(true)}
          showDone={canReport}
          onDone={report}
        />
      </div>
    </li>
  );
}

/** "Phát", "Đã xem xong" while it applies, and the link to YouTube. */
function CardActions({
  videoId,
  showPlay,
  onPlay,
  showDone,
  onDone,
}: {
  videoId: string;
  showPlay: boolean;
  onPlay: () => void;
  showDone: boolean;
  onDone: () => void;
}) {
  const link = watchUrl(videoId);
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {showPlay && (
        <button
          type="button"
          onClick={onPlay}
          className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
        >
          <Play className="size-3" aria-hidden /> {VIDEO_COPY.play}
        </button>
      )}
      {showDone && (
        <button
          type="button"
          onClick={onDone}
          className="inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-xs font-medium"
        >
          <CircleCheck className="size-3" aria-hidden /> {VIDEO_COPY.watchedDone}
        </button>
      )}
      {link && (
        <a
          href={link}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-xs font-medium"
        >
          <ExternalLink className="size-3" aria-hidden /> {VIDEO_COPY.openOnYoutube}
        </a>
      )}
    </div>
  );
}

/** The place the YouTube player is put into; it is destroyed with the card. */
function PlayerFrame({
  card,
  onEnded,
  onFailed,
}: {
  card: VideoCardData;
  onEnded: () => void;
  onFailed: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onEnded, onFailed });
  callbacks.current = { onEnded, onFailed };
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const handle = createPlayer(element, card.videoId, playerTitle(card.title), {
      onEnded: () => callbacks.current.onEnded(),
      onFailed: () => callbacks.current.onFailed(),
    });
    return () => handle.destroy();
  }, [card.videoId, card.title]);
  return <div ref={container} className="aspect-video w-full bg-muted" />;
}

/**
 * Whether "Đã xem xong" is offered and the one function the end of the player and that button
 * share: the first call reports the watch, later ones do nothing (T039, T044).
 */
function useWatchReport(
  card: VideoCardData,
  played: boolean,
  messageId: string | undefined,
  onWatched: VideoCardProps['onWatched'],
) {
  const [reported, setReported] = useState(false);
  // The player's callbacks outlive a render: they read the latest message id and handler.
  const latest = useRef({ messageId, onWatched, followedUp: card.followedUp });
  latest.current = { messageId, onWatched, followedUp: card.followedUp };
  const once = useRef<(() => boolean) | null>(null);
  once.current ??= createWatchOnce(() => {
    const { messageId: id, onWatched: send } = latest.current;
    if (id) send?.(id, card.videoId);
    setReported(true);
  });
  const report = () => {
    const { messageId: id, followedUp } = latest.current;
    if (mayReportWatch({ played: true, followedUp, messageId: id })) once.current?.();
  };
  const canReport = !reported && mayReportWatch({ played, followedUp: card.followedUp, messageId });
  return { canReport, report };
}
