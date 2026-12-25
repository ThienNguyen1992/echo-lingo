import type { SynthesizedSpeech } from './speech-client';

export interface OrderedSynthesisOptions {
  /** At most this many sentences are being made at the same time (`TTS_CONCURRENCY`). */
  concurrency: number;
  /** Aborted when the turn is stopped: sentences not started are dropped, nothing more is delivered. */
  signal: AbortSignal;
}

/**
 * Makes speech for sentences in parallel but hands the results over strictly in sentence order
 * (research R6): sentence 3 finishing before sentence 2 waits for it, so the player never gets
 * audio out of order. A sentence whose speech fails is retried once, then delivered as `null`
 * ("no audio for it") and the rest carry on (FR-016).
 */
export class OrderedSynthesis {
  private readonly waiting: { index: number; text: string }[] = [];
  private readonly finished = new Map<number, SynthesizedSpeech | null>();
  private submitted = 0;
  private delivered = 0;
  private running = 0;
  private idle: (() => void)[] = [];

  constructor(
    private readonly synthesize: (text: string) => Promise<SynthesizedSpeech | null>,
    private readonly deliver: (index: number, speech: SynthesizedSpeech | null) => void,
    private readonly options: OrderedSynthesisOptions,
  ) {
    options.signal.addEventListener('abort', () => this.stop(), { once: true });
  }

  /** Queues a sentence; returns its index (0, 1, 2, … in call order). */
  submit(text: string): number {
    const index = this.submitted;
    this.submitted += 1;
    if (this.options.signal.aborted) return index;
    this.waiting.push({ index, text });
    this.pump();
    return index;
  }

  /** Resolves when every submitted sentence has been delivered, or the turn was stopped. */
  drain(): Promise<void> {
    if (this.settled) return Promise.resolve();
    return new Promise((resolve) => this.idle.push(resolve));
  }

  private get settled(): boolean {
    return this.options.signal.aborted || this.delivered >= this.submitted;
  }

  private pump(): void {
    while (this.running < this.options.concurrency && this.waiting.length > 0) {
      const job = this.waiting.shift();
      if (!job) break;
      this.running += 1;
      void this.make(job.text).then((speech) => {
        this.running -= 1;
        this.finished.set(job.index, speech);
        this.release();
        this.pump();
      });
    }
  }

  private async make(text: string): Promise<SynthesizedSpeech | null> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (this.options.signal.aborted) return null;
      try {
        const speech = await this.synthesize(text);
        if (speech) return speech;
      } catch {
        // a failed call is the same as "no speech": retried once, then no audio
      }
    }
    return null;
  }

  private release(): void {
    while (!this.options.signal.aborted && this.finished.has(this.delivered)) {
      const speech = this.finished.get(this.delivered) ?? null;
      this.finished.delete(this.delivered);
      const index = this.delivered;
      this.delivered += 1;
      this.deliver(index, speech);
    }
    if (this.settled) this.wake();
  }

  private stop(): void {
    this.waiting.length = 0;
    this.finished.clear();
    this.wake();
  }

  private wake(): void {
    const waiters = this.idle;
    this.idle = [];
    for (const resolve of waiters) resolve();
  }
}
