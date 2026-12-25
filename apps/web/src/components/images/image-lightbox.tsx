'use client';

import type { StockImageCard } from '@echo-lingo/contracts';
import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { ImageLabel } from '@/components/images/image-label';
import { IMAGE_COPY } from '@/lib/images/copy';
import { imageAlt } from '@/lib/images/label';

/**
 * T035 (feature 007, FR-038): the enlarged picture in a native `<dialog>` opened with showModal():
 * focus moves into it, Escape closes it, the page behind cannot be used, and focus goes back to the
 * picture that was pressed. The source line stays under the photo.
 */
export function ImageLightbox({
  card,
  onClose,
}: {
  card: StockImageCard | null;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (card && !element.open) {
      element.showModal();
      // The credit links come first in the dialog; the close button is where focus starts.
      closeButton.current?.focus();
    }
    if (!card && element.open) element.close();
  }, [card]);

  return (
    <dialog
      ref={dialog}
      aria-label={IMAGE_COPY.enlargedLabel}
      onClose={onClose}
      onClick={(event) => {
        // A click on the dark area around the picture closes it too.
        if (event.target === dialog.current) dialog.current?.close();
      }}
      className="m-auto max-h-[92vh] w-[min(64rem,calc(100vw-2rem))] rounded-lg border bg-card p-3 text-foreground shadow-lg backdrop:bg-black/60"
    >
      {card && (
        <div className="flex flex-col gap-2">
          <img
            src={card.url}
            alt={imageAlt(card)}
            className="max-h-[75vh] w-full rounded-md bg-muted object-contain"
          />
          <div className="flex items-center justify-between gap-3">
            <ImageLabel card={card} />
            <button
              type="button"
              ref={closeButton}
              onClick={() => dialog.current?.close()}
              className="inline-flex items-center gap-1 rounded-lg border bg-card px-3 py-1.5 text-sm hover:bg-accent"
            >
              <X className="size-4" aria-hidden /> {IMAGE_COPY.close}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
