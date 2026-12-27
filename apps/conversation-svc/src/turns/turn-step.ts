import type {
  CorrectionMode,
  CorrectionsEvent,
  ImageCandidate,
  ImagesEvent,
  McEndedEvent,
  McStreamEvent,
  Message,
  RepeatNotice,
  SentenceAudio,
  SttWord,
  VideoCandidate,
  VideosEvent,
} from '@echo-lingo/contracts';

import type { AnalysedMistake } from '../corrections/analysis-schema';
import type { ImageState } from '../images/image-state';
import type { ImageStepState } from '../images/image-step';
import type { LearnerProfile } from '../learners/learner-profile.client';
import type { ChatTurn } from '../llm/llm-provider';
import type { FoundMemory } from '../memory/memory.repository';
import type { MessageRecord, MessageVideoRecord, SessionRecord } from '../persistence/records';
import type { StagePromptInput } from '../prompts/prompt-builder';
import type { VideoState } from '../videos/video-state';

import { StageTimer } from './timing';

/** Where a turn's progress goes (the SSE stream to the gateway). */
export interface TurnEmitter {
  /** Spoken turn: what the learner said, before `accepted` (feature 004). */
  transcript(text: string, durationMs: number): void;
  accepted(learnerMessage: Message): void;
  delta(text: string): void;
  /** A complete sentence of the reply, before its audio (subtitle highlight). */
  sentence(index: number, text: string): void;
  /** Speech of sentence `index`, in order; `audioBase64: null` = no audio for it. */
  audio(speech: SentenceAudio): void;
  /** Not understood: a temporary "please say that again" notice, nothing is stored. */
  repeat(notice: RepeatNotice): void;
  /** Feature 005: target words used for the first time in this turn. */
  vocab(words: string[]): void;
  /** Feature 012: the correction cards of this turn, once, as soon as they are known and before `done`. */
  corrections(event: CorrectionsEvent): void;
  /** Feature 006: the video cards of this turn, once, before the model's line about them. */
  videos(event: VideosEvent): void;
  /** Feature 007: the picture cards of this turn, once, before the model's line about them. */
  images(event: ImagesEvent): void;
  /** Feature 009: the session plan after this turn, once, just before `done`. */
  mc(event: McStreamEvent): void;
  done(message: Message, turnCount: number): void;
  /** Feature 009: the closing reply ended the session, once, right after `done`. */
  ended(event: McEndedEvent): void;
}

/** A recording that came with the turn (feature 004). */
export interface TurnAudio {
  data: Uint8Array;
  /** The browser's MIME type, e.g. `audio/webm;codecs=opus`. */
  mime: string;
}

/** What the analysis of one learner message came to: its mistakes, or nothing usable. */
export type AnalysisOutcome = { ok: true; mistakes: AnalysedMistake[] } | { ok: false };

/** A video shown in this turn: the id of its card (the page has it before the message is stored). */
export interface TurnVideo {
  id: string;
  video: VideoCandidate;
}

/** A stock photo shown in this turn: the id of its card (the page has it before the message is stored). */
export interface TurnImage {
  id: string;
  subject: string;
  photo: ImageCandidate;
}

/** Everything one turn needs and produces, handed from step to step. */
export interface TurnContext {
  /** Replaced (not changed) when a step moves the plan, so later steps see the new stage. */
  session: SessionRecord;
  /** The request body as received; ValidateInputStep turns it into `input`. */
  body: unknown;
  input: string;
  /** Feature 004: speak the reply (default true); false skips speech synthesis. */
  voice: boolean;
  /** Spoken turn: the recording; `input` then comes from recognition, not from `body`. */
  audio?: TurnAudio;
  /** Spoken turn: length of the speech and the recognised words (data-model.md Message). */
  speechDurationMs?: number;
  words?: SttWord[];
  /** Learner level, voice, speed and recording consent, read at the start of the turn (uncached). */
  profile?: LearnerProfile;
  /**
   * Feature 012: how corrections are shown in this turn, read from the profile at its start.
   * Unset when the profile could not be read: the turn then has no correction.
   */
  correctionMode?: CorrectionMode;
  /** Feature 012: the analysis of the learner message, started beside the reply. Never rejects. */
  analysis?: Promise<AnalysisOutcome>;
  /** Feature 012: saves the mistakes and sends the cards, beside the reply and also after a Stop. Never rejects. */
  delivery?: Promise<void>;
  /** Feature 016: earlier facts the partner may bring up, maybe none; unset while memory is not in use. */
  memories?: readonly FoundMemory[];
  /** Words from the review queue the partner may bring back; unset when this reply has no use for them. */
  reviewWords?: readonly string[];
  /** Feature 006: what the history says about video offers (LoadHistoryStep). */
  videoState?: VideoState;
  /** Feature 006: the topic the partner offered in this reply, stored with the message. */
  offerTopic?: string;
  /** Feature 006: the cards shown in this reply, stored with the message. */
  videos?: TurnVideo[];
  /** Feature 007: what the history says about pictures (LoadHistoryStep). */
  imageState?: ImageState;
  /** Feature 007: the stock photos shown in this reply, stored with the message. */
  images?: TurnImage[];
  /** Feature 007: the photo the learner added, as received (an upload turn only); gone once it is re-encoded. */
  upload?: Uint8Array;
  /** Feature 007: the id the learner's re-encoded photo is kept under in memory, and on its card (FR-026). */
  photoId?: string;
  /** Feature 007: the learner pressed "Sang bước tiếp" (an Image talk's text turn only). */
  advanceStep?: boolean;
  /** Feature 007: the step this reply is in, set for a mode that uses steps (LoadHistoryStep). */
  imageStep?: ImageStepState;
  /** Feature 009: the role and stage this reply is written in (McStageStep); unset for a session without a plan. */
  stage?: StagePromptInput;
  /** Feature 009: the host speaks without a learner message (the learner stayed silent); no turn is counted. */
  hostTurn?: boolean;
  /** Feature 006: the card whose video was just watched; set in a follow-up turn, which has no learner message. */
  followUp?: MessageVideoRecord;
  /** Stage timings of this turn (never audio or text). */
  timer: StageTimer;
  /** Earlier messages, oldest first, without the current learner message. */
  history: ChatTurn[];
  /** Aborted when the gateway closes the call (Stop, disconnect). */
  signal: AbortSignal;
  emit: TurnEmitter;
  learnerMessage?: MessageRecord;
  /** Feature 005: target words not yet used in this session (for the partner's reply hint). */
  unusedWords?: readonly string[];
  replyText: string;
  /** The model failed after writing some text; that text is kept as a stopped reply. */
  failure?: unknown;
  partnerMessage?: MessageRecord;
  turnCount: number;
}

/**
 * One link of the turn chain (Chain of Responsibility,
 * https://refactoring.guru/design-patterns/chain-of-responsibility). A step does its part and
 * calls `next()` to hand over; throwing (or not calling `next`) stops the chain.
 */
export abstract class TurnStep {
  abstract readonly name: string;
  abstract handle(context: TurnContext, next: () => Promise<void>): Promise<void>;
}

/** A context with nothing filled in yet. */
export function newTurnContext(
  fields: Pick<TurnContext, 'session' | 'body' | 'signal' | 'emit'> &
    Partial<Pick<TurnContext, 'audio' | 'upload' | 'voice' | 'timer' | 'hostTurn'>>,
): TurnContext {
  return {
    ...fields,
    voice: fields.voice ?? true,
    timer: fields.timer ?? new StageTimer(),
    input: '',
    history: [],
    replyText: '',
    turnCount: fields.session.turnCount,
  };
}
