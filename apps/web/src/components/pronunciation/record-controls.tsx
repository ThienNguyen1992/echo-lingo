'use client';

import { Loader2, Mic, RotateCcw, Square } from 'lucide-react';
import type { ReactNode } from 'react';

import { RecordingIndicator } from '@/components/conversation/recording-indicator';
import { BUTTON } from '@/components/pronunciation/styles';
import { FIRST_HINT, MAX_RECORD_SECONDS, UNSUPPORTED_RECORDING } from '@/lib/pronunciation/labels';
import type { useAttempt } from '@/lib/pronunciation/use-attempt';
import type { RecordingAttempt } from '@/lib/pronunciation/use-scored-recording';
import { cn } from '@/lib/utils';

type Attempt = ReturnType<typeof useAttempt>;

/** The record button's words: it follows what the learner has done so far. */
function recordLabel(recording: boolean, tried: boolean, againLabel: string): string {
  if (recording) return 'Dừng và chấm điểm';
  return tried ? againLabel : 'Ghi âm';
}

export function RecordButton({
  attempt,
  againLabel,
}: {
  attempt: RecordingAttempt;
  againLabel: string;
}) {
  const { recorder, recording, scoring, toggle } = attempt;
  const waiting = recorder.status === 'requesting' || recorder.supported === undefined;
  const tried = attempt.result !== null || attempt.notice !== null;
  return (
    <button
      type="button"
      onClick={toggle}
      disabled={scoring || waiting}
      aria-pressed={recording}
      className={cn(BUTTON, recording && 'border-destructive bg-destructive text-white')}
    >
      {recording ? (
        <Square className="size-4" aria-hidden />
      ) : (
        <Mic className="size-4" aria-hidden />
      )}
      {recordLabel(recording, tried, againLabel)}
    </button>
  );
}

/** What is going on while recording or scoring; `children` when neither is. */
export function RecordingProgress({
  attempt,
  children,
}: {
  attempt: RecordingAttempt;
  children: ReactNode;
}) {
  const { recording, scoring } = attempt;
  if (recording) {
    return (
      <RecordingIndicator
        level={attempt.recorder.level}
        seconds={attempt.recorder.seconds}
        limitSeconds={MAX_RECORD_SECONDS}
      />
    );
  }
  if (scoring) {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        Đang chấm điểm…
      </p>
    );
  }
  return children;
}

function OwnRecording({ attempt }: { attempt: Attempt }) {
  if (!attempt.ownUrl || attempt.recording) return null;
  return (
    <>
      <audio controls src={attempt.ownUrl} aria-label="Nghe lại bản ghi của bạn" className="h-10" />
      <button type="button" className={BUTTON} onClick={attempt.forget} disabled={attempt.scoring}>
        <RotateCcw className="size-4" aria-hidden />
        Bỏ bản ghi
      </button>
    </>
  );
}

/** What to say when nothing is running: the last problem, or how to begin. */
function IdleHint({ notice, result }: Attempt) {
  if (notice) return <p className="max-w-xl text-sm">{notice}</p>;
  if (!result) return <p className="text-sm text-muted-foreground">{FIRST_HINT}</p>;
  return null;
}

/** Record, stop (the recording is scored), play it back, discard it, and what is going on. */
export function RecordControls({ attempt }: { attempt: Attempt }) {
  if (attempt.recorder.supported === false) {
    return (
      <p role="note" className="text-sm text-muted-foreground">
        {UNSUPPORTED_RECORDING}
      </p>
    );
  }
  return (
    <div className="flex flex-col items-start gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <RecordButton attempt={attempt} againLabel="Ghi âm lại" />
        <OwnRecording attempt={attempt} />
      </div>
      <RecordingProgress attempt={attempt}>
        <IdleHint {...attempt} />
      </RecordingProgress>
    </div>
  );
}
