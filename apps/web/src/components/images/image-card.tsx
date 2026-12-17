import type { ImageCard as ImageCardData } from '@echo-lingo/contracts';

import { ImageLabel } from '@/components/images/image-label';
import { IMAGE_COPY } from '@/lib/images/copy';
import { imageAlt, pictureSource } from '@/lib/images/label';
import { cn } from '@/lib/utils';

interface ImageCardProps {
  card: ImageCardData;
  /** Several pictures share a row: the small address is used and the card is narrower. */
  shared: boolean;
  onEnlarge: (id: string) => void;
}

/**
 * T035 (feature 007, FR-009, FR-038): one picture card — the photo as a button that enlarges it, its
 * source line below. The photo is a plain `<img>` of the service's own host with a text alternative.
 * An uploaded photo keeps no picture on the server, so its card is only the label (phase 6 adds the
 * live preview).
 */
export function ImageCard({ card, shared, onEnlarge }: ImageCardProps) {
  return (
    <li
      className={cn(
        'flex flex-col gap-1 overflow-hidden rounded-xl border bg-card p-1 text-card-foreground',
        shared ? 'w-[calc(33%-0.25rem)] min-w-28 flex-1' : 'w-full max-w-md',
      )}
      data-testid="image-card"
    >
      {card.kind === 'stock' && (
        <button
          type="button"
          onClick={() => onEnlarge(card.id)}
          aria-label={`${IMAGE_COPY.enlarge}: ${imageAlt(card)}`}
          className="overflow-hidden rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <img
            src={pictureSource(card, shared)}
            alt={imageAlt(card)}
            width={card.width}
            height={card.height}
            loading="lazy"
            className="aspect-[3/2] w-full bg-muted object-cover"
          />
        </button>
      )}
      <div className="px-2 pb-1">
        <ImageLabel card={card} />
      </div>
    </li>
  );
}
