'use client';

import type { VideoCard as VideoCardData } from '@echo-lingo/contracts';
import { ExternalLink, Play } from 'lucide-react';
import { useState } from 'react';

import { embedUrl, lengthLabel, watchUrl } from '@/lib/videos/format';

/**
 * T031 (feature 006, FR-011, FR-018): one video card — picture, title, channel, length, "Phát" and
 * "Mở trên YouTube". The player is created only when "Phát" is pressed, so showing a card loads
 * nothing from the video site but its picture (sent without a referrer). Text is shown as plain
 * text, never as HTML.
 */
export function VideoCard({ card }: { card: VideoCardData }) {
  const [playing, setPlaying] = useState(false);
  const player = embedUrl(card.videoId);
  const link = watchUrl(card.videoId);
  return (
    <li className="flex w-full max-w-sm flex-col overflow-hidden rounded-xl border bg-card text-card-foreground">
      {playing && player ? (
        <iframe
          title={`Video: ${card.title}`}
          src={player}
          className="aspect-video w-full"
          allow="encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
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
        <div className="mt-2 flex flex-wrap gap-2">
          {!playing && player && (
            <button
              type="button"
              onClick={() => setPlaying(true)}
              className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
            >
              <Play className="size-3" aria-hidden /> Phát
            </button>
          )}
          {link && (
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-xs font-medium"
            >
              <ExternalLink className="size-3" aria-hidden /> Mở trên YouTube
            </a>
          )}
        </div>
      </div>
    </li>
  );
}
