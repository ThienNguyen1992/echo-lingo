'use client';

import type { ChangeEvent } from 'react';
import { useRef } from 'react';

import { DOCUMENT_ACCEPT, formatDocumentSize, validatePickedDocument } from '@/lib/topics/document';

export interface TopicDocumentPickerProps {
  file: File | null;
  disabled?: boolean;
  error: string | null;
  onPick: (file: File | null) => void;
  onReject: (message: string) => void;
}

function PickedFileBadge({
  file,
  disabled,
  onClear,
}: {
  file: File;
  disabled?: boolean;
  onClear: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm">
      <span className="truncate">
        <strong className="font-medium">{file.name}</strong>{' '}
        <span className="text-muted-foreground">({formatDocumentSize(file.size)})</span>
      </span>
      <button
        type="button"
        disabled={disabled}
        onClick={onClear}
        className="shrink-0 text-xs text-muted-foreground underline hover:text-foreground disabled:opacity-50"
      >
        Bỏ tệp
      </button>
    </div>
  );
}

/** Browser-side optional document attachment control (FR-001, FR-002). */
export function TopicDocumentPicker({
  file,
  disabled,
  error,
  onPick,
  onReject,
}: TopicDocumentPickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0] ?? null;
    event.target.value = '';
    if (!picked) return;
    const problem = validatePickedDocument(picked);
    if (problem) return onReject(problem);
    onPick(picked);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={inputRef}
          id="topic-document-input"
          type="file"
          accept={DOCUMENT_ACCEPT}
          disabled={disabled}
          aria-label="Chọn tệp tài liệu đính kèm"
          className="sr-only"
          onChange={handleChange}
        />
        <button
          type="button"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
          className="rounded-lg border bg-card px-3 py-1.5 text-sm font-medium hover:bg-accent disabled:opacity-50"
        >
          Đính kèm tài liệu
        </button>
        <span className="text-xs text-muted-foreground">
          PDF, DOCX hoặc TXT, tối đa 2 MB (không lưu tệp)
        </span>
      </div>
      {file && <PickedFileBadge file={file} disabled={disabled} onClear={() => onPick(null)} />}
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
