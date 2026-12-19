'use client';

import type { ImageCard as ImageCardData, StockImageCard } from '@echo-lingo/contracts';
import { useState } from 'react';

import { ImageLabel } from '@/components/images/image-label';
import { usePhotoPreview } from '@/components/images/photo-previews';
import { IMAGE_COPY } from '@/lib/images/copy';
import { imageAlt, pictureSource } from '@/lib/images/label';
import { IMAGE_MESSAGES } from '@/lib/images/messages';
import { cn } from '@/lib/utils';

interface ImageCardProps {
  card: ImageCardData;
  /** Several pictures share a row: the small address is used and the card is narrower. */
  shared: boolean;
  onEnlarge: (id: string) => void;
}

/**
 * T035, T068 (feature 007, FR-009, FR-038): one picture card — the photo as a button that enlarges
 * it, its source line below. The box keeps the card's `width / height` aspect ratio whether the
 * photo loads or fails (`onError` shows "Ảnh này không còn hiển thị được" without a layout jump).
 * An uploaded photo keeps no picture on the server: its card shows the preview made in this page
 * while the page has it, and afterwards only "Ảnh của bạn · không được lưu trên máy chủ" (SD-15).
 */
export function ImageCard({ card, shared, onEnlarge }: ImageCardProps) {
  const preview = usePhotoPreview(card.id);
  return (
    <li
      className={cn(
        'flex flex-col gap-1 overflow-hidden rounded-xl border bg-card p-1 text-card-foreground',
        shared ? 'w-[calc(33%-0.25rem)] min-w-28 flex-1' : 'w-full max-w-md',
      )}
      data-testid="image-card"
    >
      {card.kind === 'stock' && <StockPicture card={card} shared={shared} onEnlarge={onEnlarge} />}
      {card.kind === 'upload' && preview && (
        <img
          src={preview}
          alt={IMAGE_COPY.ownLabel}
          className="max-h-72 w-full rounded-lg bg-muted object-contain"
        />
      )}
      <div className="px-2 pb-1">
        {card.kind === 'upload' && !preview ? (
          <p className="text-xs text-muted-foreground" data-testid="own-not-kept">
            {IMAGE_COPY.ownNotKept}
          </p>
        ) : (
          <ImageLabel card={card} />
        )}
      </div>
    </li>
  );
}

function StockPicture({
  card,
  shared,
  onEnlarge,
}: {
  card: StockImageCard;
  shared: boolean;
  onEnlarge: (id: string) => void;
}) {
  const src = pictureSource(card, shared);
  const [brokenSrc, setBrokenSrc] = useState<string | null>(null);
  const aspectRatio = `${card.width} / ${card.height}`;

  if (brokenSrc === src) {
    return (
      <div
        role="status"
        data-testid="image-broken"
        style={{ aspectRatio }}
        className="flex w-full items-center justify-center rounded-lg bg-muted px-3 text-center text-xs text-muted-foreground"
      >
        {IMAGE_MESSAGES.brokenPhoto}
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onEnlarge(card.id)}
      aria-label={`${IMAGE_COPY.enlarge}: ${imageAlt(card)}`}
      className="block w-full overflow-hidden rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      <img
        src={src}
        alt={imageAlt(card)}
        width={card.width}
        height={card.height}
        loading="lazy"
        onError={() => setBrokenSrc(src)}
        style={{ aspectRatio }}
        className="block w-full bg-muted object-cover"
      />
    </button>
  );
}
