'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { deleteAllRecordings } from '@/lib/voice/own-recording';

/**
 * T094 (FR-025): "delete all my recordings" with a confirmation. Native `<dialog>` like the end
 * dialog. The transcripts stay; the play controls disappear (open conversations are read again).
 */
export function DeleteRecordings() {
  const dialog = useRef<HTMLDialogElement>(null);
  const queryClient = useQueryClient();
  const [state, setState] = useState<'idle' | 'deleting' | 'done' | 'failed'>('idle');

  async function confirm() {
    dialog.current?.close();
    setState('deleting');
    const ok = await deleteAllRecordings();
    setState(ok ? 'done' : 'failed');
    if (ok) await queryClient.invalidateQueries({ queryKey: ['session'] });
  }

  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        disabled={state === 'deleting'}
        className="rounded-lg border bg-card px-3 py-1.5 hover:bg-accent disabled:opacity-50"
      >
        Xoá tất cả bản ghi giọng của tôi
      </button>
      {state === 'done' && <p role="status">Đã xoá các bản ghi giọng. Tin nhắn vẫn còn nguyên.</p>}
      {state === 'failed' && (
        <p role="alert" className="text-destructive">
          Chưa xoá được bản ghi. Thử lại sau nhé.
        </p>
      )}
      <dialog
        ref={dialog}
        aria-labelledby="delete-recordings-title"
        className="m-auto w-[min(24rem,calc(100vw-2rem))] rounded-lg border bg-card p-5 text-foreground shadow-lg backdrop:bg-black/40"
      >
        <h2 id="delete-recordings-title" className="font-semibold">
          Xoá tất cả bản ghi giọng?
        </h2>
        <p className="mt-2 text-muted-foreground">
          Mọi bản ghi giọng nói của bạn sẽ bị xoá và không khôi phục được. Nội dung các tin nhắn vẫn
          được giữ.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            autoFocus
            onClick={() => dialog.current?.close()}
            className="rounded-lg border bg-card px-3 py-1.5 hover:bg-accent"
          >
            Giữ lại
          </button>
          <button
            type="button"
            onClick={() => void confirm()}
            className="rounded-lg bg-destructive px-3 py-1.5 font-medium text-white hover:opacity-90"
          >
            Xoá tất cả
          </button>
        </div>
      </dialog>
    </div>
  );
}
