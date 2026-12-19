'use client';

import { ImagePlus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';

import { UploadPanel } from '@/components/images/upload-panel';
import {
  UPLOAD_ACCEPT,
  markNoticed,
  needsNotice,
  refusalFor,
  UPLOAD_COPY,
} from '@/lib/images/upload';

interface PhotoUploadProps {
  sessionId: string;
  /** A reply runs or the socket is not ready: the photo may be picked later, not sent now. */
  disabled: boolean;
  /** Sends the photo with its optional line; false when it could not be sent. */
  onSend: (file: File, caption: string) => Promise<boolean>;
}

interface Picked {
  file: File;
  url: string;
}

function PhotoTrigger({
  input,
  onChoose,
  disabled,
}: {
  input: React.RefObject<HTMLInputElement | null>;
  onChoose: (event: ChangeEvent<HTMLInputElement>) => void;
  disabled: boolean;
}) {
  return (
    <>
      <input
        ref={input}
        type="file"
        accept={UPLOAD_ACCEPT}
        onChange={onChoose}
        className="sr-only"
        // Reached only through the button below, so it stays out of the keyboard and reader order.
        aria-hidden="true"
        tabIndex={-1}
        data-testid="photo-input"
      />
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={disabled}
        title={UPLOAD_COPY.button}
        aria-label={UPLOAD_COPY.button}
        className="inline-flex h-10 items-center rounded-lg border bg-card px-3 text-sm hover:bg-accent disabled:opacity-50"
      >
        <ImagePlus className="size-4" aria-hidden />
      </button>
    </>
  );
}

/**
 * T062 (feature 007, US4): the button that adds a photo of one's own, for every conversation mode. The type and
 * size are checked here first, so a refused file sends nothing (SC-008); an accepted one shows its preview and
 * waits for the learner to press "Gửi ảnh". The preview is made from the file in this page (never uploaded for it).
 */
export function PhotoUpload({ sessionId, disabled, onSend }: PhotoUploadProps) {
  const input = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [caption, setCaption] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  // A preview address lives until the photo is sent or dropped, or the page closes.
  useEffect(
    () => () => {
      if (picked) URL.revokeObjectURL(picked.url);
    },
    [picked],
  );

  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ''; // the same file may be chosen again
    if (!file) return;
    const refusal = refusalFor(file);
    setProblem(refusal);
    if (refusal) return setPicked(null);
    setPicked({ file, url: URL.createObjectURL(file) });
  };

  const drop = () => {
    setPicked(null);
    setCaption('');
    setProblem(null);
  };

  const send = async () => {
    if (!picked || sending) return;
    setSending(true);
    const sent = await onSend(picked.file, caption.trim());
    setSending(false);
    if (!sent) return setProblem(UPLOAD_COPY.notSent);
    markNoticed(sessionId);
    drop();
  };

  return (
    <>
      <PhotoTrigger input={input} onChoose={choose} disabled={disabled && !picked} />
      {problem && (
        <p role="alert" className="order-first basis-full text-xs text-destructive">
          {problem}
        </p>
      )}
      {picked && (
        <UploadPanel
          previewUrl={picked.url}
          caption={caption}
          onCaption={setCaption}
          notice={needsNotice(sessionId)}
          sending={sending || disabled}
          onSend={() => void send()}
          onCancel={drop}
        />
      )}
    </>
  );
}
