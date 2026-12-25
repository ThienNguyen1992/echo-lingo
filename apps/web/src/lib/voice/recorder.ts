import { classifyMicError } from './mic-errors.ts';
import type { MicProblem } from './mic-errors.ts';

/**
 * T034: the rules of recording a spoken turn, with no React and no globals, so `node --test` can
 * drive them with fakes (use-recorder.test.mjs). `useRecorder` gives them the real browser.
 *
 * - hold to talk: `start()` on press, `stop()` on release (a release while the browser still asks
 *   for the microphone stops as soon as it starts);
 * - under 0.5 s the recording is dropped with a hint (`tooShort`), nothing is sent;
 * - at 60 s it stops by itself and what was said is sent (`hitLimit`);
 * - one recording at a time: a second `start()` is ignored;
 * - `discard()` stops and throws the recording away (the connection was lost).
 */
export const MIN_RECORDING_MS = 500;
export const MAX_RECORDING_MS = 60_000;

/** Types to try, best first; the first the browser supports is used (Safari only has mp4). */
export const PREFERRED_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg',
];

export interface TrackLike {
  stop(): void;
}
export interface StreamLike {
  getTracks(): TrackLike[];
}
export interface RecorderLike {
  readonly mimeType: string;
  ondataavailable: ((event: { data: { size: number } }) => void) | null;
  onstop: (() => void) | null;
  onerror: (() => void) | null;
  start(): void;
  stop(): void;
}
export interface RecorderConstructor {
  new (stream: StreamLike, options?: { mimeType?: string }): RecorderLike;
  isTypeSupported?(mime: string): boolean;
}

/** What the recorder needs from the browser; tests pass fakes. */
export interface RecorderEnv {
  getUserMedia?: (constraints: { audio: boolean }) => Promise<StreamLike>;
  MediaRecorder?: RecorderConstructor;
  now: () => number;
  setTimeout: (callback: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
  /** Makes the final audio from the chunks (a `Blob` in the browser). */
  makeBlob: (chunks: unknown[], mime: string) => unknown;
}

export type RecorderStatus = 'idle' | 'requesting' | 'recording';

export type RecorderEvent =
  | { type: 'recorded'; blob: unknown; mime: string; durationMs: number; hitLimit: boolean }
  | { type: 'tooShort'; durationMs: number }
  | { type: 'problem'; problem: MicProblem };

/** True when this browser can record (the speak button is hidden otherwise). */
export function isRecordingSupported(env: Pick<RecorderEnv, 'getUserMedia' | 'MediaRecorder'>) {
  return typeof env.getUserMedia === 'function' && typeof env.MediaRecorder === 'function';
}

/** The first of `PREFERRED_MIME_TYPES` the browser can record, or undefined (it then picks). */
export function pickMimeType(recorder: RecorderConstructor): string | undefined {
  return PREFERRED_MIME_TYPES.find((mime) => recorder.isTypeSupported?.(mime) === true);
}

export class Recorder {
  private status: RecorderStatus = 'idle';
  private releaseRequested = false;
  private discarded = false;
  private stream?: StreamLike;
  private recorder?: RecorderLike;
  private chunks: unknown[] = [];
  private startedAt = 0;
  private limitTimer: unknown;
  private hitLimit = false;

  private readonly env: RecorderEnv;
  private readonly onEvent: (event: RecorderEvent) => void;
  private readonly onStatus: (status: RecorderStatus) => void;

  // No parameter properties: Node's type stripping (the unit tests) does not run them.
  constructor(
    env: RecorderEnv,
    onEvent: (event: RecorderEvent) => void,
    onStatus: (status: RecorderStatus) => void = () => undefined,
  ) {
    this.env = env;
    this.onEvent = onEvent;
    this.onStatus = onStatus;
  }

  get current(): RecorderStatus {
    return this.status;
  }

  /** The open microphone stream while recording (the level meter listens to it). */
  get micStream(): StreamLike | undefined {
    return this.stream;
  }

  /** The press: asks for the microphone (once) and starts recording. */
  async start(): Promise<void> {
    if (this.status !== 'idle') return;
    const { getUserMedia, MediaRecorder } = this.env;
    if (!getUserMedia || !MediaRecorder) {
      this.onEvent({ type: 'problem', problem: 'failed' });
      return;
    }
    this.releaseRequested = false;
    this.discarded = false;
    this.hitLimit = false;
    this.setStatus('requesting');
    const stream = await this.openMicrophone(getUserMedia);
    if (!stream) return;
    this.stream = stream;
    this.chunks = [];
    const mimeType = pickMimeType(MediaRecorder);
    const recorder = this.createRecorder(MediaRecorder, stream, mimeType);
    if (!recorder) return;
    this.recorder = recorder;
    this.startedAt = this.env.now();
    recorder.start();
    this.setStatus('recording');
    this.limitTimer = this.env.setTimeout(() => {
      this.hitLimit = true;
      this.stop();
    }, MAX_RECORDING_MS);
    // Released while the browser was still asking: stop at once (a clip too short to send).
    if (this.releaseRequested) this.stop();
  }

  /** The microphone, or undefined after reporting why not (or after a discard while asking). */
  private async openMicrophone(
    getUserMedia: NonNullable<RecorderEnv['getUserMedia']>,
  ): Promise<StreamLike | undefined> {
    let stream: StreamLike;
    try {
      stream = await getUserMedia({ audio: true });
    } catch (error) {
      this.setStatus('idle');
      if (!this.discarded) this.onEvent({ type: 'problem', problem: classifyMicError(error) });
      return undefined;
    }
    if (!this.discarded) return stream;
    for (const track of stream.getTracks()) track.stop();
    this.setStatus('idle');
    return undefined;
  }

  private createRecorder(
    MediaRecorder: RecorderConstructor,
    stream: StreamLike,
    mimeType: string | undefined,
  ): RecorderLike | undefined {
    let recorder: RecorderLike;
    try {
      recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    } catch {
      this.release();
      this.onEvent({ type: 'problem', problem: 'failed' });
      return undefined;
    }
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) this.chunks.push(event.data);
    };
    recorder.onstop = () => this.finish(recorder.mimeType || mimeType || 'audio/webm');
    recorder.onerror = () => {
      this.discarded = true;
      this.release();
      this.onEvent({ type: 'problem', problem: 'failed' });
    };
    return recorder;
  }

  /** The release: ends the recording and delivers it (or `tooShort`). */
  stop(): void {
    if (this.status === 'requesting') this.releaseRequested = true;
    else if (this.status === 'recording') this.recorder?.stop();
  }

  /** Throws the recording away without delivering it (the connection was lost). */
  discard(): void {
    this.discarded = true;
    if (this.status === 'recording') this.recorder?.stop();
  }

  private finish(mime: string): void {
    const durationMs = Math.max(0, this.env.now() - this.startedAt);
    const { discarded, hitLimit, chunks } = this;
    this.release();
    if (discarded) return;
    if (durationMs < MIN_RECORDING_MS || chunks.length === 0) {
      this.onEvent({ type: 'tooShort', durationMs });
      return;
    }
    this.onEvent({
      type: 'recorded',
      blob: this.env.makeBlob(chunks, mime),
      mime,
      durationMs: Math.min(durationMs, MAX_RECORDING_MS),
      hitLimit,
    });
  }

  private release(): void {
    if (this.limitTimer !== undefined) this.env.clearTimeout(this.limitTimer);
    this.limitTimer = undefined;
    for (const track of this.stream?.getTracks() ?? []) track.stop();
    this.stream = undefined;
    this.recorder = undefined;
    this.chunks = [];
    this.setStatus('idle');
  }

  private setStatus(status: RecorderStatus): void {
    this.status = status;
    this.onStatus(status);
  }
}

/** Elements where Space types a space (or presses a control) instead of starting to talk. */
const TEXT_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/**
 * The Space-key rule: Space starts a recording only when no text field has focus, so typing a
 * space in the message box still works. `element` is `document.activeElement`.
 */
export function spaceStartsRecording(
  element: { tagName?: string; isContentEditable?: boolean } | null | undefined,
): boolean {
  if (!element) return true;
  if (element.isContentEditable) return false;
  return !TEXT_TAGS.has((element.tagName ?? '').toUpperCase());
}
