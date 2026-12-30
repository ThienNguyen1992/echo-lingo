'use client';

import { TURN_TEXT_MAX } from '@echo-lingo/contracts';
import { useState } from 'react';
import type { FormEvent, KeyboardEvent, ReactNode } from 'react';

interface ComposerProps {
  /** A reply is running or the socket is not ready. */
  disabled: boolean;
  disabledHint?: string;
  onSend(text: string): void;
  /** While a reply runs: the Dừng button (FR-007); `stopping` once it was pressed. */
  onStop?: () => void;
  stopping?: boolean;
  /** Next to the send button: the speak button (feature 004), so typing stays available. */
  speak?: ReactNode;
  /** Feature 007: the button that adds the learner's own photo, and its panel above the box. */
  attach?: ReactNode;
}

/**
 * T039: the learner's message box. 1–1,000 characters after trimming (FR-003); Enter sends,
 * Shift+Enter adds a line. Disabled while the partner answers (FR-005).
 */
export function Composer({
  disabled,
  disabledHint,
  onSend,
  onStop,
  stopping,
  speak,
  attach,
}: ComposerProps) {
  const [text, setText] = useState('');
  const trimmed = text.trim();
  const tooLong = trimmed.length > TURN_TEXT_MAX;
  const canSend = !disabled && trimmed.length > 0 && !tooLong;

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (!canSend) return;
    onSend(trimmed);
    setText('');
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) submit(event);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-1 border-t pt-3">
      <div className="flex flex-wrap items-end gap-2">
        <label htmlFor="composer" className="sr-only">
          Tin nhắn của bạn
        </label>
        <textarea
          id="composer"
          rows={2}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Viết bằng tiếng Anh, bí từ thì hỏi tiếng Việt… (Enter để gửi, Shift+Enter để xuống dòng)"
          aria-invalid={tooLong}
          aria-describedby="composer-hint"
          className="min-h-[3rem] min-w-0 grow basis-64 resize-none rounded-lg border bg-card px-3 py-2 text-sm"
        />
        <div className="ml-auto flex flex-wrap items-end gap-2">
          {attach}
          {speak}
          {onStop ? (
            <button
              type="button"
              onClick={onStop}
              disabled={stopping}
              className="h-10 rounded-lg border bg-card px-4 text-sm font-medium hover:bg-accent disabled:opacity-50"
            >
              {stopping ? 'Đang dừng…' : 'Dừng'}
            </button>
          ) : (
            <button
              type="submit"
              disabled={!canSend}
              className="h-10 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
            >
              Gửi
            </button>
          )}
        </div>
      </div>
      <p id="composer-hint" className="text-xs text-muted-foreground" aria-live="polite">
        {tooLong
          ? `Tin nhắn dài quá ${TURN_TEXT_MAX.toLocaleString('vi-VN')} ký tự, hãy rút gọn lại.`
          : disabled && disabledHint
            ? disabledHint
            : `${trimmed.length}/${TURN_TEXT_MAX.toLocaleString('vi-VN')}`}
      </p>
    </form>
  );
}
