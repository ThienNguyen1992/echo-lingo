'use client';

import { useRef } from 'react';

/**
 * T065: **Kết thúc** with a confirmation (FR-018). A native `<dialog>` opened with showModal():
 * focus moves into it, Esc closes it, and the page behind cannot be used meanwhile.
 */
export function EndConversationButton({
  onConfirm,
  ending,
}: {
  onConfirm: () => void;
  ending: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);

  const confirm = () => {
    dialog.current?.close();
    onConfirm();
  };

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        disabled={ending}
        className="ml-auto rounded-lg border bg-card px-3 py-1.5 text-sm font-medium hover:bg-accent disabled:opacity-50"
      >
        {ending ? 'Đang kết thúc…' : 'Kết thúc'}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="end-dialog-title"
        className="m-auto w-[min(24rem,calc(100vw-2rem))] rounded-lg border bg-card p-5 text-foreground shadow-lg backdrop:bg-black/40"
      >
        <h2 id="end-dialog-title" className="font-semibold">
          Kết thúc cuộc trò chuyện?
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Sau khi kết thúc, bạn vẫn xem lại được tin nhắn nhưng không gửi thêm được nữa.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            autoFocus
            onClick={() => dialog.current?.close()}
            className="rounded-lg border bg-card px-3 py-1.5 text-sm hover:bg-accent"
          >
            Tiếp tục nói
          </button>
          <button
            type="button"
            onClick={confirm}
            className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            Kết thúc
          </button>
        </div>
      </dialog>
    </>
  );
}
