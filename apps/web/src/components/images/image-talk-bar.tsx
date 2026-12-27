import type { ImageCard as ImageCardData, ImageStep } from '@echo-lingo/contracts';
import { ChevronsRight } from 'lucide-react';

import { AnotherImageButton } from '@/components/images/another-image-button';
import { ImageCards } from '@/components/images/image-cards';
import { ImageStepIndicator } from '@/components/images/image-step-indicator';
import { advanceDisabled, STEP_COPY } from '@/lib/images/steps';

/**
 * T052 (feature 007, US2, FR-017–FR-019): the top of an Image talk — the picture being talked about, large and
 * pinned, the indicator of the step, and the two buttons: **Ảnh khác** (another picture, back to step 1) and
 * **Sang bước tiếp** (the next step at once).
 */
export function ImageTalkBar({
  step,
  status,
  ended,
  pinned,
  onAnother,
  onAdvance,
}: {
  step: ImageStep;
  status: string;
  ended: boolean;
  pinned: readonly ImageCardData[];
  onAnother: () => void;
  onAdvance: () => void;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-card p-3" data-testid="image-talk-bar">
      {pinned.length > 0 && (
        // Stacked on a narrow screen: smaller, so that the photo leaves room for the messages.
        <div
          aria-label={STEP_COPY.pinned}
          role="group"
          data-testid="pinned-picture"
          className="max-w-[36dvh] lg:max-w-none"
        >
          <ImageCards cards={pinned} />
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ImageStepIndicator current={step} />
        {!ended && (
          <div className="flex items-center gap-2">
            <AnotherImageButton onAnother={onAnother} disabled={status !== 'ready'} />
            <button
              type="button"
              onClick={onAdvance}
              disabled={advanceDisabled(step, status, ended)}
              className="inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-accent disabled:opacity-50"
            >
              <ChevronsRight className="size-3" aria-hidden /> {STEP_COPY.advance}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
