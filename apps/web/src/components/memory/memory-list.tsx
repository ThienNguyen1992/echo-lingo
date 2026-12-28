'use client';

import type { MemoryItem, MemoryList as Memories } from '@echo-lingo/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRef, useState } from 'react';

import { MascotNote } from '@/components/mascot';
import { deleteMemory, getMemories, memoriesKey } from '@/lib/memory/api';
import { MEMORY_COPY as COPY, memoryDate } from '@/lib/memory/copy';

/** T024 (feature 016, FR-013, FR-014): what the partner remembers, each with a delete button. */
export function MemoryList() {
  const query = useQuery({ queryKey: memoriesKey, queryFn: getMemories, retry: 1 });
  return (
    <>
      {query.isPending && (
        <p role="status" className="text-sm text-muted-foreground">
          {COPY.loading}
        </p>
      )}
      {query.isError && (
        <div role="alert" className="flex items-center gap-3 text-sm text-muted-foreground">
          <span>{COPY.unavailable}</span>
          <button
            type="button"
            onClick={() => void query.refetch()}
            className="rounded-lg border px-3 py-1.5 text-xs font-medium hover:bg-accent"
          >
            {COPY.retry}
          </button>
        </div>
      )}
      {query.data && <Remembered memories={query.data.memories} />}
    </>
  );
}

function Remembered({ memories }: { memories: MemoryItem[] }) {
  const queryClient = useQueryClient();
  const dialog = useRef<HTMLDialogElement>(null);
  const result = useRef<HTMLParagraphElement>(null);
  const [chosen, setChosen] = useState<MemoryItem | null>(null);
  const [state, setState] = useState<'idle' | 'deleting' | 'deleted' | 'deleteFailed'>('idle');

  async function confirm({ id }: MemoryItem) {
    dialog.current?.close();
    setState('deleting');
    try {
      await deleteMemory(id);
      queryClient.setQueryData<Memories>(
        memoriesKey,
        (old) => old && { memories: old.memories.filter((memory) => memory.id !== id) },
      );
      setState('deleted');
      // The button that had the focus is gone with its row.
      result.current?.focus();
    } catch {
      setState('deleteFailed');
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p
        ref={result}
        role="status"
        tabIndex={-1}
        className={`min-h-5 text-sm outline-none ${state === 'deleteFailed' ? 'text-destructive' : 'text-muted-foreground'}`}
      >
        {(state === 'deleted' || state === 'deleteFailed') && COPY[state]}
      </p>
      {memories.length === 0 ? (
        <MascotNote mood="listening">
          <h2 className="font-medium">{COPY.emptyTitle}</h2>
          <p className="text-sm text-muted-foreground">{COPY.emptyHint}</p>
          <Link
            href="/talk"
            className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
          >
            {COPY.emptyCta}
          </Link>
        </MascotNote>
      ) : (
        <ul aria-label={COPY.listLabel} className="flex flex-col gap-3">
          {memories.map((memory) => (
            <MemoryRow
              key={memory.id}
              memory={memory}
              busy={state === 'deleting'}
              onDelete={() => {
                setChosen(memory);
                dialog.current?.showModal();
              }}
            />
          ))}
        </ul>
      )}
      <DeleteDialog
        dialog={dialog}
        text={chosen?.text}
        onConfirm={() => chosen && void confirm(chosen)}
      />
    </div>
  );
}

function MemoryRow({
  memory,
  busy,
  onDelete,
}: {
  memory: MemoryItem;
  busy: boolean;
  onDelete: () => void;
}) {
  return (
    <li className="flex items-start justify-between gap-4 rounded-lg border bg-card p-4">
      <div className="flex min-w-0 flex-col gap-1">
        <p lang="en" className="font-medium">
          {memory.text}
        </p>
        <p className="text-sm break-words text-muted-foreground">
          {COPY.sourceLabel} <q lang="en">{memory.source}</q>
        </p>
        <time dateTime={memory.lastSeenAt} className="text-xs text-muted-foreground">
          {memoryDate(memory.lastSeenAt)}
        </time>
      </div>
      <button
        type="button"
        aria-label={`${COPY.delete}: ${memory.text}`}
        disabled={busy}
        onClick={onDelete}
        className="rounded-lg border bg-card px-3 py-1.5 text-sm text-destructive hover:bg-accent disabled:opacity-50"
      >
        {COPY.delete}
      </button>
    </li>
  );
}

function DeleteDialog({
  dialog,
  text,
  onConfirm,
}: {
  dialog: React.RefObject<HTMLDialogElement | null>;
  text?: string;
  onConfirm: () => void;
}) {
  return (
    <dialog
      ref={dialog}
      aria-labelledby="delete-memory-title"
      className="m-auto w-[min(24rem,calc(100vw-2rem))] rounded-lg border bg-card p-5 text-foreground shadow-lg backdrop:bg-black/40"
    >
      <h2 id="delete-memory-title" className="font-semibold">
        {COPY.deleteTitle}
      </h2>
      <p lang="en" className="mt-2 text-sm">
        {text}
      </p>
      <p className="mt-2 text-sm text-muted-foreground">{COPY.deleteHint}</p>
      <div className="mt-5 flex justify-end gap-2">
        <button
          type="button"
          autoFocus
          onClick={() => dialog.current?.close()}
          className="rounded-lg border bg-card px-3 py-1.5 text-sm hover:bg-accent"
        >
          {COPY.deleteCancel}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="rounded-lg bg-destructive px-3 py-1.5 text-sm font-medium text-white hover:opacity-90"
        >
          {COPY.deleteConfirm}
        </button>
      </div>
    </dialog>
  );
}
