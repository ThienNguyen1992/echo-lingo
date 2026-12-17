'use client';

import type { ImageCard as ImageCardData, StockImageCard } from '@echo-lingo/contracts';
import { useState } from 'react';

import { ImageCard } from '@/components/images/image-card';
import { ImageLightbox } from '@/components/images/image-lightbox';
import { IMAGE_COPY } from '@/lib/images/copy';
import { close, enlarge, keepIfPresent, LIGHTBOX_CLOSED } from '@/lib/images/lightbox';

/**
 * T035 (feature 007, FR-002, FR-004): the pictures under a partner message in the order the server
 * chose — one large card, or a row of up to three — and the enlarged one. Nothing is shown for a
 * message without pictures.
 */
export function ImageCards({ cards }: { cards?: readonly ImageCardData[] }) {
  const [lightbox, setLightbox] = useState(LIGHTBOX_CLOSED);
  if (!cards || cards.length === 0) return null;
  const open = keepIfPresent(
    lightbox,
    cards.map((card) => card.id),
  );
  const enlarged = cards.find(
    (card): card is StockImageCard => card.kind === 'stock' && card.id === open.openId,
  );
  const shared = cards.length > 1;
  return (
    <>
      <ul
        aria-label={IMAGE_COPY.listLabel}
        className="flex w-full max-w-full flex-row flex-wrap items-start gap-2"
      >
        {cards.map((card) => (
          <ImageCard
            key={card.id}
            card={card}
            shared={shared}
            onEnlarge={(id) => setLightbox((state) => enlarge(state, id))}
          />
        ))}
      </ul>
      <ImageLightbox card={enlarged ?? null} onClose={() => setLightbox(close())} />
    </>
  );
}
