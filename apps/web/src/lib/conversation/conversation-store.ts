import type {
  CorrectionsEvent,
  ImageCard,
  Message,
  RepeatNotice,
  SessionPlan,
  TargetWordCount,
  VideoCard,
} from '@echo-lingo/contracts';

import { applyCorrections, mergeCards, withDoubts, withHidden } from '../corrections/cards.ts';
import { clockSkewMs } from '../mc/countdown.ts';

/**
 * T037: the state of one conversation screen, outside React (Observer: components subscribe with
 * useSyncExternalStore). A pure reducer so it can be tested with `node --test`.
 */
export type ConversationStatus = 'connecting' | 'ready' | 'replying' | 'error';

export interface ConversationState {
  status: ConversationStatus;
  /** Stored messages by `seq`, each once (several tabs receive the same events). */
  messages: Message[];
  /** The partner's reply while it is being written; null when none runs. */
  live: string | null;
  /**
   * A spoken turn on its way (feature 004): `{ text: null }` while the recording is being
   * recognised, then the recognised text until the stored learner message replaces it.
   */
  pending: PendingSpeech | null;
  /** Code of the last error (Vietnamese text chosen by the screen); null when none. */
  error: string | null;
  /** The learner pressed Dừng and the stop is on its way. */
  stopping: boolean;
  /** The learner confirmed Kết thúc and the end is on its way. */
  ending: boolean;
  /** Set once the conversation is over (FR-018): read-only from then on. */
  ended: SessionEndSummary | null;
  /** The connection dropped after the screen was ready (FR-026): banner on, sending off. */
  reconnecting: boolean;
  /** The reply being spoken (feature 004): its sentences and which one is heard now. */
  speech: SpeechState | null;
  /** The browser keeps sound locked until a click: a play control is shown (FR-017). */
  soundBlocked: boolean;
  /** "Please say that again" (feature 004): temporary, never stored, gone with the next turn. */
  repeat: RepeatNotice | null;
  /** The one-time "voice unavailable" note: `show` once a sentence could not be spoken. */
  voiceNote: 'idle' | 'show' | 'dismissed';
  /** Feature 005: target words already used by the learner in this session (idempotent). */
  usedWords: string[];
  /** Feature 012: how many more mistakes of a learner message were saved without a card. */
  hiddenCards: Readonly<Record<string, number>>;
  /** Accuracy First: words of a learner message that may be wrong; gone after a reload. */
  doubts: Readonly<Record<string, readonly string[]>>;
  /** Feature 006: the video cards of the reply being written (they belong to the stored reply once it ends). */
  liveVideos: VideoCard[];
  /** Feature 007: the picture cards of the reply being written (they belong to the stored reply once it ends). */
  liveImages: ImageCard[];
  /** Feature 009: the plan of a guided session (stage, time); null for a session from before it. */
  plan: SessionPlan | null;
  /** Feature 009: the service's clock minus this page's, in ms (from the last `mc:state`). */
  planSkew: number;
}

export interface SpokenSentence {
  text: string;
  /** `pending` until its audio arrives; `none` = it could not be spoken (marked on the bubble). */
  audio: 'pending' | 'ok' | 'none';
}

export interface SpeechState {
  sentences: SpokenSentence[];
  /** Index of the sentence being heard, or null between sentences. */
  speaking: number | null;
  /** The stored message these sentences belong to; null while the reply is still being written. */
  messageId: string | null;
  /** The reply's last sentence has arrived. */
  finished: boolean;
}

export interface PendingSpeech {
  text: string | null;
}

export interface SessionEndSummary {
  durationSec: number;
  turnCount: number;
  targetWords?: TargetWordCount | null;
}

export type ConversationAction =
  | {
      type: 'loaded';
      messages: Message[];
      usedWords?: readonly string[];
      plan?: SessionPlan | null;
    }
  | { type: 'joined' }
  /**
   * The stored conversation, read again after a reconnection: it replaces the list (so nothing
   * is missing or shown twice) and drops any half-written reply, which the stored one stands for.
   */
  | {
      type: 'snapshot';
      messages: Message[];
      ended: SessionEndSummary | null;
      usedWords?: readonly string[];
      plan?: SessionPlan | null;
    }
  /**
   * Feature 009: the plan after a turn, a skip, or on joining, with the service's time; `receivedAt` is this
   * page's clock when it arrived. An older plan (another tab, a late event) is ignored.
   */
  | { type: 'mcState'; plan: SessionPlan; serverNow: string; receivedAt: number }
  | { type: 'vocabUsed'; words: readonly string[] }
  /** Feature 012: the correction cards of the turn, shown under the learner's message. */
  | { type: 'corrections'; event: CorrectionsEvent }
  /** Feature 006: the video cards of the reply being written, sent once before its last line. */
  | { type: 'videos'; cards: VideoCard[] }
  /** Feature 007: the picture cards of the reply being written, sent once before its line about them. */
  | { type: 'images'; cards: ImageCard[] }
  /** Feature 006: the learner watched a card's video; its follow-up question is now being written. */
  | { type: 'videoWatched'; messageId: string; videoId: string }
  | { type: 'disconnected' }
  /** A recording was handed to the socket: it is being recognised. */
  | { type: 'audioSent' }
  /** What the learner said, recognised (shown at once as their message). */
  | { type: 'transcript'; text: string }
  | { type: 'accepted'; message: Message }
  | { type: 'delta'; text: string }
  /**
   * The reply ended. `message` is the stored reply, or null when the gateway stopped it before
   * it could read it; then the text shown so far stays as a stopped message dated `at`.
   */
  | { type: 'done'; message: Message | null; state: 'complete' | 'stopped'; at: string }
  /** Feature 004: a complete sentence of the reply, sent before its audio. */
  | { type: 'sentence'; index: number; text: string }
  /** The audio of a sentence arrived (`ok: false` = no audio for it). */
  | { type: 'sentenceAudio'; index: number; ok: boolean }
  /** The player started a sentence, or went quiet (null). */
  | { type: 'speaking'; index: number | null }
  | { type: 'soundBlocked'; blocked: boolean }
  /** A replay of a stored message starts (the opener, later any reply). */
  | { type: 'replayStarted'; messageId: string }
  /** All sentences of the replay have arrived. */
  | { type: 'speechFinished' }
  /** The sound was stopped by the learner (Stop, a new message): the highlight goes away. */
  | { type: 'speechCleared' }
  | { type: 'dismissVoiceNote' }
  /** The recording was not understood: a notice instead of a message. */
  | { type: 'repeat'; notice: RepeatNotice }
  | { type: 'stopRequested' }
  /** A recording made while interrupting could not be sent: the stopped reply did not end in time. */
  | { type: 'interruptBusy' }
  | { type: 'endRequested' }
  | ({ type: 'ended' } & SessionEndSummary)
  | { type: 'error'; code: string }
  | { type: 'dismissError' };

export const INITIAL_CONVERSATION: ConversationState = {
  status: 'connecting',
  messages: [],
  live: null,
  pending: null,
  error: null,
  stopping: false,
  ending: false,
  ended: null,
  reconnecting: false,
  repeat: null,
  speech: null,
  soundBlocked: false,
  voiceNote: 'idle',
  usedWords: [],
  hiddenCards: {},
  doubts: {},
  liveVideos: [],
  liveImages: [],
  plan: null,
  planSkew: 0,
};

/**
 * Feature 009: true when `incoming` is behind `current` (an earlier stage, or fewer replies in the same stage).
 * The same position is not older: a skip or a new `hostTurnDue` changes the plan without moving it.
 */
export function isOlderPlan(incoming: SessionPlan, current: SessionPlan | null): boolean {
  if (!current) return false;
  if (incoming.stageIndex !== current.stageIndex) return incoming.stageIndex < current.stageIndex;
  return incoming.stageTurns < current.stageTurns;
}

/** Appends words not yet in `existing`, preserving order (idempotent across tabs/reconnects). */
function mergeWords(existing: readonly string[], added: readonly string[]): string[] {
  const seen = new Set(existing);
  const next = [...existing];
  for (const word of added) {
    if (seen.has(word)) continue;
    seen.add(word);
    next.push(word);
  }
  return next.length === existing.length ? (existing as string[]) : next;
}

/**
 * The same message again (another tab, a re-sent copy) without correction cards or video cards
 * keeps the ones already shown (features 012, 006 and 007).
 */
function withShown(message: Message, shown: Message | undefined): Message {
  const cards = mergeCards(shown?.corrections ?? [], message.corrections ?? []);
  const videos = latest(message.videos, shown?.videos);
  const images = latest(message.images, shown?.images);
  return {
    ...message,
    ...(cards.length > 0 ? { corrections: cards } : {}),
    ...(videos.length > 0 ? { videos } : {}),
    ...(images.length > 0 ? { images } : {}),
  };
}

/** The cards a message came with, else the ones already shown for it. */
function latest<T>(incoming: T[] | undefined, shown: T[] | undefined): T[] {
  return incoming?.length ? incoming : (shown ?? []);
}

/** Adds or replaces messages by id and keeps them ordered by `seq`. */
function merge(messages: Message[], added: Message[]): Message[] {
  const byId = new Map(messages.map((m) => [m.id, m]));
  for (const message of added) byId.set(message.id, withShown(message, byId.get(message.id)));
  return [...byId.values()].sort((a, b) => a.seq - b.seq);
}

/** The reply to keep when a reply ends: the stored one, or the shown text as a stopped one. */
function finalReply(
  state: ConversationState,
  { message, state: ended, at }: Extract<ConversationAction, { type: 'done' }>,
): Message[] {
  if (message) return [message];
  const text = state.live?.trim();
  if (ended !== 'stopped' || !text) return [];
  const seq = (state.messages.at(-1)?.seq ?? 0) + 1;
  return [
    {
      id: `local-stopped-${seq}`,
      seq,
      author: 'partner',
      content: text,
      state: 'stopped',
      createdAt: at,
      hasRecording: false,
      audioDurationMs: null,
      corrections: [],
      videos: [],
      videoOffer: null,
      images: [],
      imageStep: null,
    },
  ];
}

const EMPTY_SPEECH: SpeechState = {
  sentences: [],
  speaking: null,
  messageId: null,
  finished: false,
};

/** The sentences of the reply in `state`, adding or changing the one at `index`. */
function withSentence(
  state: ConversationState,
  index: number,
  change: (sentence: SpokenSentence) => SpokenSentence,
): SpeechState {
  const speech = state.speech ?? EMPTY_SPEECH;
  const sentences = [...speech.sentences];
  sentences[index] = change(sentences[index] ?? { text: '', audio: 'pending' });
  return { ...speech, sentences };
}

/** The reply ended: its sentences now belong to the stored message and the highlight may end. */
function finishSpeech(speech: SpeechState | null, messageId: string | null): SpeechState | null {
  if (!speech || speech.sentences.length === 0) return null;
  if (messageId === null && speech.messageId === null) return null;
  return { ...speech, messageId: messageId ?? speech.messageId, finished: true };
}

type Handlers = {
  [T in ConversationAction['type']]: (
    state: ConversationState,
    action: Extract<ConversationAction, { type: T }>,
  ) => ConversationState;
};

/** One small function per action (keeps each transition readable). */
const HANDLERS: Handlers = {
  loaded: (state, { messages, usedWords, plan }) => ({
    ...state,
    messages: merge(state.messages, messages),
    usedWords: usedWords ? mergeWords(state.usedWords, usedWords) : state.usedWords,
    // The stored plan only fills an empty place: a newer one from the socket is never overwritten.
    plan: state.plan ?? plan ?? null,
  }),
  mcState: (state, { plan, serverNow, receivedAt }) =>
    isOlderPlan(plan, state.plan)
      ? state
      : { ...state, plan, planSkew: clockSkewMs(serverNow, receivedAt) },
  joined: (state) => ({
    ...state,
    status: state.live === null ? 'ready' : 'replying',
    reconnecting: false,
    error: null,
  }),
  snapshot: (state, { messages, ended, usedWords, plan }) => ({
    ...state,
    messages: [...messages].sort((a, b) => a.seq - b.seq),
    live: null,
    liveVideos: [],
    liveImages: [],
    pending: null,
    stopping: false,
    ended: ended ?? state.ended,
    usedWords: usedWords ? [...new Set(usedWords)] : state.usedWords,
    plan: plan && !isOlderPlan(plan, state.plan) ? plan : state.plan,
    speech: null,
    repeat: null,
  }),
  vocabUsed: (state, { words }) => ({
    ...state,
    usedWords: mergeWords(state.usedWords, words),
  }),
  corrections: (state, { event }) => ({
    ...state,
    messages: applyCorrections(state.messages, event),
    hiddenCards: withHidden(state.hiddenCards, event),
    doubts: withDoubts(state.doubts, event),
  }),
  disconnected: (state) => ({
    ...state,
    status: 'connecting',
    live: null,
    liveVideos: [],
    liveImages: [],
    pending: null,
    stopping: false,
    reconnecting: true,
    speech: null,
    repeat: null,
    soundBlocked: false,
  }),
  audioSent: (state) => ({
    ...state,
    status: 'replying',
    pending: { text: null },
    error: null,
    speech: null,
    repeat: null,
  }),
  transcript: (state, { text }) => ({ ...state, status: 'replying', pending: { text } }),
  accepted: (state, { message }) => ({
    ...state,
    status: 'replying',
    messages: merge(state.messages, [message]),
    live: '',
    liveVideos: [],
    liveImages: [],
    pending: null,
    error: null,
    speech: null,
    repeat: null,
  }),
  videos: (state, { cards }) => ({ ...state, liveVideos: cards }),
  images: (state, { cards }) => ({ ...state, liveImages: cards }),
  videoWatched: (state, { messageId, videoId }) => ({
    ...state,
    status: 'replying',
    live: '',
    liveVideos: [],
    liveImages: [],
    error: null,
    messages: state.messages.map((message) =>
      message.id === messageId
        ? {
            ...message,
            videos: message.videos?.map((card) =>
              card.videoId === videoId ? { ...card, followedUp: true } : card,
            ),
          }
        : message,
    ),
  }),
  delta: (state, { text }) => ({ ...state, status: 'replying', live: (state.live ?? '') + text }),
  done: (state, action) => ({
    ...state,
    status: 'ready',
    live: null,
    liveVideos: [],
    liveImages: [],
    pending: null,
    stopping: false,
    messages: merge(state.messages, finalReply(state, action)),
    speech: finishSpeech(state.speech, action.message?.id ?? null),
  }),
  sentence: (state, { index, text }) => ({
    ...state,
    speech: withSentence(state, index, () => ({ text, audio: 'pending' })),
  }),
  sentenceAudio: (state, { index, ok }) => ({
    ...state,
    speech: withSentence(state, index, (sentence) => ({
      ...sentence,
      audio: ok ? 'ok' : 'none',
    })),
    voiceNote: !ok && state.voiceNote === 'idle' ? 'show' : state.voiceNote,
  }),
  speaking: (state, { index }) => {
    // The sentences stay (the "no audio" marks belong to the reply); only the highlight moves.
    return state.speech ? { ...state, speech: { ...state.speech, speaking: index } } : state;
  },
  soundBlocked: (state, { blocked }) => ({ ...state, soundBlocked: blocked }),
  replayStarted: (state, { messageId }) => ({
    ...state,
    speech: { ...EMPTY_SPEECH, messageId },
  }),
  speechFinished: (state) => ({
    ...state,
    speech: state.speech ? finishSpeech(state.speech, null) : null,
  }),
  speechCleared: (state) => ({ ...state, speech: null, repeat: null, soundBlocked: false }),
  repeat: (state, { notice }) => ({
    ...state,
    status: 'ready',
    pending: null,
    live: null,
    error: null,
    repeat: notice,
  }),
  dismissVoiceNote: (state) => ({ ...state, voiceNote: 'dismissed' }),
  stopRequested: (state) => (state.status === 'replying' ? { ...state, stopping: true } : state),
  // Not `error`: that one ends the reply on screen, and this reply is still running.
  interruptBusy: (state) => ({ ...state, error: 'REPLY_IN_PROGRESS' }),
  endRequested: (state) => (state.ended ? state : { ...state, ending: true, error: null }),
  // A reply still on screen stays as stopped (the gateway stops it before ending).
  ended: (state, { durationSec, turnCount, targetWords }) => ({
    ...state,
    status: 'ready',
    live: null,
    pending: null,
    stopping: false,
    ending: false,
    ended:
      targetWords !== undefined
        ? { durationSec, turnCount, targetWords }
        : { durationSec, turnCount },
  }),
  error: (state, { code }) => ({
    ...state,
    status: state.status === 'connecting' ? 'error' : 'ready',
    live: null,
    liveVideos: [],
    liveImages: [],
    pending: null,
    stopping: false,
    ending: false,
    error: code,
  }),
  dismissError: (state) => ({ ...state, error: null }),
};

export function reduceConversation(
  state: ConversationState,
  action: ConversationAction,
): ConversationState {
  const handle = HANDLERS[action.type] as (
    state: ConversationState,
    action: ConversationAction,
  ) => ConversationState;
  return handle(state, action);
}

export interface ConversationStore {
  subscribe(listener: () => void): () => void;
  getSnapshot(): ConversationState;
  dispatch(action: ConversationAction): void;
}

export function createConversationStore(
  initial: ConversationState = INITIAL_CONVERSATION,
): ConversationStore {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => state,
    dispatch(action) {
      state = reduceConversation(state, action);
      for (const listener of listeners) listener();
    },
  };
}
