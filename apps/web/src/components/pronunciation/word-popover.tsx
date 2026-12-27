'use client';

import { Loader2, Volume2, X } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { BUTTON } from '@/components/pronunciation/styles';
import type { WordResult } from '@/lib/pronunciation/api';
import {
  MODEL_UNAVAILABLE,
  NOTHING_TO_COMPARE,
  PHONE_MARK,
  phoneAriaLabel,
  RATING_INFO,
  soundText,
} from '@/lib/pronunciation/labels';
import { useModelAudio } from '@/lib/pronunciation/use-model-audio';

interface WordPopoverProps {
  word: WordResult;
  onClose(): void;
}

function PhoneTable({ word }: { word: WordResult }) {
  return (
    <table className="w-full text-sm">
      <caption className="sr-only">So sánh âm chuẩn và âm bạn đọc của từ {word.text}</caption>
      <thead>
        <tr className="text-left text-muted-foreground">
          <th scope="col" className="py-1 pr-3 font-medium">
            Âm chuẩn
          </th>
          <th scope="col" className="py-1 pr-3 font-medium">
            Bạn đọc
          </th>
          <th scope="col" className="py-1 font-medium">
            Kết quả
          </th>
        </tr>
      </thead>
      <tbody>
        {word.phones.map((phone, index) => (
          <tr
            key={`${index}-${phone.expected}`}
            aria-label={phoneAriaLabel(phone.expected, phone.heard, phone.status)}
            data-status={phone.status}
            className={phone.status === 'ok' ? '' : 'font-semibold'}
          >
            <td className="py-1 pr-3 font-mono">{soundText(phone.expected)}</td>
            <td className="py-1 pr-3 font-mono">{soundText(phone.heard)}</td>
            <td className="py-1">
              <span aria-hidden>{PHONE_MARK[phone.status].symbol} </span>
              {PHONE_MARK[phone.status].label}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ListenWord({ text, label = 'Nghe từ này' }: { text: string; label?: string }) {
  const model = useModelAudio(text);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        className={BUTTON}
        onClick={() => void model.play('normal')}
        disabled={model.state === 'loading'}
      >
        {model.state === 'loading' ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : (
          <Volume2 className="size-4" aria-hidden />
        )}
        {label}
      </button>
      {model.state === 'failed' && (
        <p role="status" className="text-sm text-muted-foreground">
          {MODEL_UNAVAILABLE}
        </p>
      )}
    </div>
  );
}

/**
 * T050 (FR-006, FR-020): the sounds of one word, expected next to heard, with a mark and a word
 * for each (not colour alone) and a button to hear the word. A native modal `<dialog>`: focus moves
 * in and stays in, Escape closes it, and focus goes back to the word that opened it.
 */
export function WordPopover({ word, onClose }: WordPopoverProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="word-popover-title"
      onClose={onClose}
      onClick={(event) => event.target === dialog.current && dialog.current?.close()}
      className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-lg border bg-card p-5 text-foreground shadow-lg backdrop:bg-black/40"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="word-popover-title" className="text-lg font-semibold">
            {word.text}
          </h2>
          <p className="text-sm text-muted-foreground">
            {RATING_INFO[word.rating].label} · {word.score} điểm
          </p>
        </div>
        <button
          type="button"
          autoFocus
          aria-label="Đóng"
          onClick={() => dialog.current?.close()}
          className="rounded-lg p-1 hover:bg-accent"
        >
          <X className="size-5" aria-hidden />
        </button>
      </div>
      <div className="mt-4 flex flex-col gap-4">
        {word.rating === 'missing' ? (
          <p role="note" className="text-sm">
            {NOTHING_TO_COMPARE}
          </p>
        ) : (
          <PhoneTable word={word} />
        )}
        <ListenWord text={word.text} />
      </div>
    </dialog>
  );
}
