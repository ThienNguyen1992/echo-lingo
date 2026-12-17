import { ImagePlus } from 'lucide-react';

import { ANOTHER_LABEL } from '@/lib/images/another';

/**
 * T040 (feature 007, FR-014): **Ảnh khác**, under the newest partner message that has pictures. It sends
 * the fixed request as a normal turn; it waits while a reply is being written.
 */
export function AnotherImageButton({
  onAnother,
  disabled,
}: {
  onAnother: () => void;
  disabled: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onAnother}
      disabled={disabled}
      className="inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-accent disabled:opacity-50"
    >
      <ImagePlus className="size-3" aria-hidden /> {ANOTHER_LABEL}
    </button>
  );
}
