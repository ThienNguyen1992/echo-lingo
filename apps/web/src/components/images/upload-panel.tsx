import { UPLOAD_CAPTION_MAX, UPLOAD_COPY } from '@/lib/images/upload';

interface UploadPanelProps {
  /** The local address of the chosen photo (an object URL). */
  previewUrl: string;
  caption: string;
  onCaption: (text: string) => void;
  /** True the first time in a conversation: the notice is shown before the photo goes (FR-028). */
  notice: boolean;
  sending: boolean;
  onSend: () => void;
  onCancel: () => void;
}

function UploadActions({
  sending,
  onSend,
  onCancel,
}: Pick<UploadPanelProps, 'sending' | 'onSend' | 'onCancel'>) {
  return (
    <div className="flex justify-end gap-2">
      <button
        type="button"
        onClick={onCancel}
        disabled={sending}
        className="h-8 rounded-md border px-3 text-xs font-medium hover:bg-accent disabled:opacity-50"
      >
        {UPLOAD_COPY.cancel}
      </button>
      <button
        type="button"
        onClick={onSend}
        disabled={sending}
        className="h-8 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground disabled:opacity-50"
      >
        {UPLOAD_COPY.send}
      </button>
    </div>
  );
}

/**
 * T062 (feature 007, US4): above the message box, the photo the learner chose with a small preview labelled
 * "Ảnh của bạn", an optional line to go with it and, the first time, the one-time notice.
 */
export function UploadPanel({
  previewUrl,
  caption,
  onCaption,
  notice,
  sending,
  onSend,
  onCancel,
}: UploadPanelProps) {
  return (
    <div
      className="order-first flex basis-full flex-col gap-2 rounded-lg border bg-card p-2"
      data-testid="upload-panel"
    >
      <div className="flex items-start gap-3">
        <figure className="flex shrink-0 flex-col gap-1">
          <img
            src={previewUrl}
            alt={UPLOAD_COPY.previewAlt}
            className="h-20 w-28 rounded-md bg-muted object-cover"
          />
          <figcaption className="text-xs text-muted-foreground">
            {UPLOAD_COPY.previewLabel}
          </figcaption>
        </figure>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <label htmlFor="upload-caption" className="text-xs font-medium">
            {UPLOAD_COPY.captionLabel}
          </label>
          <input
            id="upload-caption"
            type="text"
            value={caption}
            maxLength={UPLOAD_CAPTION_MAX}
            placeholder={UPLOAD_COPY.captionPlaceholder}
            onChange={(event) => onCaption(event.target.value)}
            className="rounded-md border bg-background px-2 py-1.5 text-sm"
          />
          {notice ? (
            <p role="note" className="text-xs text-muted-foreground" data-testid="upload-notice">
              {UPLOAD_COPY.notice}
            </p>
          ) : (
            <details className="text-xs text-muted-foreground">
              <summary className="cursor-pointer">{UPLOAD_COPY.noticeAgain}</summary>
              {UPLOAD_COPY.notice}
            </details>
          )}
        </div>
      </div>
      <UploadActions sending={sending} onSend={onSend} onCancel={onCancel} />
    </div>
  );
}
