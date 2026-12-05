'use client';

import { TURN_TEXT_MAX } from '@echo-lingo/contracts';
import { useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';

interface ComposerProps {
  /** A reply is running or the socket is not ready. */
  disabled: boolean;
  disabledHint?: string;
  onSend(text: string): void;
}

/**
 * T039: the learner's message box. 1–1,000 characters after trimming (FR-003); Enter sends,
 * Shift+Enter adds a line. Disabled while the partner answers (FR-005).
 */
export function Composer({ disabled, disabledHint, onSend }: ComposerProps) {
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
      <div className="flex items-end gap-2">
        <label htmlFor="composer" className="sr-only">
          Tin nhắn của bạn
        </label>
        <textarea
          id="composer"
          rows={2}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Viết bằng tiếng Anh… (Enter để gửi, Shift+Enter để xuống dòng)"
          aria-invalid={tooLong}
          aria-describedby="composer-hint"
          className="min-h-[3rem] flex-1 resize-none rounded-md border bg-background px-3 py-2 text-sm"
        />
        <button
          type="submit"
          disabled={!canSend}
          className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          Gửi
        </button>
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
