import type {
  CorrectionsEvent,
  Message,
  RepeatNotice,
  SentenceAudio,
  ImagesEvent,
  McEndedEvent,
  McStreamEvent,
  VideosEvent,
} from '@echo-lingo/contracts';

import { OrderedSynthesis } from '../speech/ordered-synthesis';
import { SentenceChunker } from '../speech/sentence-chunker';
import type { SynthesizedSpeech } from '../speech/speech-client';

import type { TurnEmitter } from './turn-step';

export interface SpeakingOptions {
  /** Makes the speech of one sentence (voice and speed already chosen); null = no audio. */
  synthesize: (text: string) => Promise<SynthesizedSpeech | null>;
  concurrency: number;
  signal: AbortSignal;
  /** Called once, when the first sentence's audio is sent (the `firstAudioMs` stage). */
  onFirstAudio?: () => void;
}

/**
 * Decorator of `TurnEmitter` (https://refactoring.guru/design-patterns/decorator): the model's
 * `delta`s still pass through unchanged, and in addition each complete sentence is announced
 * (`sentence`) and its speech is started at once, so the first sentence is heard while the model
 * is still writing (FR-012). Speech is sent as `audio` strictly in sentence order.
 *
 * `done` is held back until `finish()` has sent the last sentence's audio, so the stream ends
 * with the audio and not before it (contracts/voice-api.md); the `corrections` event is held with
 * it and goes out just before it.
 */
export class SpeakingEmitter implements TurnEmitter {
  private readonly chunker = new SentenceChunker();
  private readonly queue: OrderedSynthesis;
  private readonly texts: string[] = [];
  private firstAudioSent = false;
  private held: { message: Message; turnCount: number } | null = null;
  private heldCorrections: CorrectionsEvent | null = null;
  private heldMc: McStreamEvent | null = null;
  private heldEnded: McEndedEvent | null = null;

  constructor(
    private readonly inner: TurnEmitter,
    private readonly options: SpeakingOptions,
  ) {
    this.queue = new OrderedSynthesis(
      (text) => options.synthesize(text),
      (index, speech) => this.sendAudio(index, speech),
      { concurrency: options.concurrency, signal: options.signal },
    );
  }

  transcript(text: string, durationMs: number): void {
    this.inner.transcript(text, durationMs);
  }

  accepted(learnerMessage: Message): void {
    this.inner.accepted(learnerMessage);
  }

  delta(text: string): void {
    this.inner.delta(text);
    for (const sentence of this.chunker.push(text)) this.speak(sentence);
  }

  sentence(index: number, text: string): void {
    this.inner.sentence(index, text);
  }

  audio(speech: SentenceAudio): void {
    this.inner.audio(speech);
  }

  /** Cards are not spoken: they pass straight through, before the line about them. */
  videos(event: VideosEvent): void {
    this.inner.videos(event);
  }

  images(event: ImagesEvent): void {
    this.inner.images(event);
  }

  repeat(notice: RepeatNotice): void {
    this.inner.repeat(notice);
  }

  vocab(words: string[]): void {
    this.inner.vocab(words);
  }

  /** Held like `done`: the cards go after the last audio and right before it. */
  corrections(event: CorrectionsEvent): void {
    this.heldCorrections = event;
  }

  /** Held with `done`: the plan goes out after the corrections and right before it. */
  mc(event: McStreamEvent): void {
    this.heldMc = event;
  }

  done(message: Message, turnCount: number): void {
    this.held = { message, turnCount };
  }

  /** Held with `done`: the end of the session goes out right after it. */
  ended(event: McEndedEvent): void {
    this.heldEnded = event;
  }

  /**
   * After the model finished (or failed, or was stopped): says the last sentence, waits for every
   * audio, then sends the held `done`. A stopped reply drops what is not yet spoken (FR-014).
   */
  async finish(): Promise<void> {
    if (!this.options.signal.aborted) {
      for (const sentence of this.chunker.flush()) this.speak(sentence);
      await this.queue.drain();
    }
    const held = this.held;
    this.held = null;
    const cards = this.heldCorrections;
    this.heldCorrections = null;
    const plan = this.heldMc;
    this.heldMc = null;
    const ended = this.heldEnded;
    this.heldEnded = null;
    if (cards) this.inner.corrections(cards);
    if (plan) this.inner.mc(plan);
    if (held) this.inner.done(held.message, held.turnCount);
    if (ended) this.inner.ended(ended);
  }

  private speak(text: string): void {
    if (this.options.signal.aborted) return;
    const index = this.texts.length;
    this.texts.push(text);
    this.inner.sentence(index, text);
    this.queue.submit(text);
  }

  private sendAudio(index: number, speech: SynthesizedSpeech | null): void {
    if (speech && !this.firstAudioSent) {
      this.firstAudioSent = true;
      this.options.onFirstAudio?.();
    }
    this.inner.audio({
      index,
      audioBase64: speech ? speech.audio.toString('base64') : null,
      mime: speech?.mime ?? 'audio/ogg',
    });
  }
}
