/**
 * T052: plays the sentences of a reply one after another through the Web Audio API (research R7).
 * Plain TypeScript with no imports, so `node --test` can load it with a fake `AudioContext`.
 *
 * Observer (https://refactoring.guru/design-patterns/observer): the screen subscribes to
 * `start` (highlight the sentence being spoken), `end`, `idle` (nothing left to play) and
 * `blocked` (the browser keeps sound locked until the learner clicks).
 */
export type PlayerContext = Pick<
  AudioContext,
  'state' | 'destination' | 'resume' | 'decodeAudioData' | 'createBufferSource' | 'createAnalyser'
>;

export type PlayerEvent =
  | { type: 'start'; index: number }
  | { type: 'end'; index: number }
  | { type: 'idle' }
  | { type: 'blocked'; blocked: boolean };

type Slot = { kind: 'decoding' } | { kind: 'skip' } | { kind: 'ready'; buffer: AudioBuffer };

function defaultContext(): PlayerContext {
  const Context =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  return new Context();
}

function toArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

export class AudioQueuePlayer {
  private context: PlayerContext | null = null;
  private analyserNode: AnalyserNode | null = null;
  private readonly slots = new Map<number, Slot>();
  private readonly listeners = new Set<(event: PlayerEvent) => void>();
  /** Index of the sentence to play next. */
  private next = 0;
  private current: AudioBufferSourceNode | null = null;
  /** Bumped by `stop()`: a sentence still being decoded for an older reply is dropped. */
  private generation = 0;
  private working = false;
  private isBlocked = false;

  private readonly createContext: () => PlayerContext;

  constructor(createContext: () => PlayerContext = defaultContext) {
    this.createContext = createContext;
  }

  subscribe(listener: (event: PlayerEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** The volume tap, for the avatar of a later feature; null until the first sentence arrives. */
  get analyser(): AnalyserNode | null {
    return this.analyserNode;
  }

  /** Sound is locked until a click (autoplay policy) and a sentence is waiting. */
  get blocked(): boolean {
    return this.isBlocked;
  }

  /** Something is still being decoded or played. */
  get busy(): boolean {
    return this.working;
  }

  /**
   * Call from a click or key press: creates or resumes the audio context (FR-017) and plays
   * what is waiting. Safe to call every time the learner acts.
   */
  async unlock(): Promise<void> {
    const context = this.ensureContext();
    if (context.state === 'suspended') await context.resume().catch(() => undefined);
    this.pump();
  }

  /** Adds the speech of sentence `index` (null = no audio for it: skipped when its turn comes). */
  enqueue(index: number, audioBase64: string | null): void {
    this.working = true;
    if (audioBase64 === null) {
      this.slots.set(index, { kind: 'skip' });
      this.pump();
      return;
    }
    const context = this.ensureContext();
    const generation = this.generation;
    this.slots.set(index, { kind: 'decoding' });
    const settle = (slot: Slot) => {
      if (generation !== this.generation) return;
      this.slots.set(index, slot);
      this.pump();
    };
    context.decodeAudioData(toArrayBuffer(audioBase64)).then(
      (buffer) => settle({ kind: 'ready', buffer }),
      () => settle({ kind: 'skip' }),
    );
  }

  /** Stops at once, drops everything queued and forgets the reply (Stop, a new turn, leaving). */
  stop(): void {
    this.generation += 1;
    const source = this.current;
    this.current = null;
    if (source) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        // already stopped
      }
    }
    this.slots.clear();
    this.next = 0;
    this.setBlocked(false);
    this.finishIfIdle();
  }

  private ensureContext(): PlayerContext {
    if (!this.context) {
      this.context = this.createContext();
      this.analyserNode = this.context.createAnalyser();
      this.analyserNode.connect(this.context.destination);
    }
    return this.context;
  }

  private pump(): void {
    if (this.current) return;
    for (;;) {
      const slot = this.slots.get(this.next);
      if (!slot || slot.kind === 'decoding') {
        this.setBlocked(false);
        this.finishIfIdle();
        return;
      }
      if (slot.kind === 'skip') {
        this.slots.delete(this.next);
        this.next += 1;
        continue;
      }
      if (!this.context || this.context.state !== 'running') {
        this.setBlocked(true);
        return;
      }
      this.setBlocked(false);
      this.play(this.next, slot.buffer);
      return;
    }
  }

  private play(index: number, buffer: AudioBuffer): void {
    const context = this.ensureContext();
    const source = context.createBufferSource();
    source.buffer = buffer;
    if (this.analyserNode) source.connect(this.analyserNode);
    this.slots.delete(index);
    this.next = index + 1;
    this.current = source;
    source.onended = () => {
      if (this.current !== source) return;
      this.current = null;
      this.emit({ type: 'end', index });
      this.pump();
      this.finishIfIdle();
    };
    source.start();
    this.emit({ type: 'start', index });
  }

  private finishIfIdle(): void {
    if (!this.working || this.current || this.slots.size > 0) return;
    this.working = false;
    this.emit({ type: 'idle' });
  }

  private setBlocked(blocked: boolean): void {
    if (this.isBlocked === blocked) return;
    this.isBlocked = blocked;
    this.emit({ type: 'blocked', blocked });
  }

  private emit(event: PlayerEvent): void {
    for (const listener of this.listeners) listener(event);
  }
}
