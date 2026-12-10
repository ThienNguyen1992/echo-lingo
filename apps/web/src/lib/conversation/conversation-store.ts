import type { Message } from '@echo-lingo/contracts';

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
}

export interface PendingSpeech {
  text: string | null;
}

export interface SessionEndSummary {
  durationSec: number;
  turnCount: number;
}

export type ConversationAction =
  | { type: 'loaded'; messages: Message[] }
  | { type: 'joined' }
  /**
   * The stored conversation, read again after a reconnection: it replaces the list (so nothing
   * is missing or shown twice) and drops any half-written reply, which the stored one stands for.
   */
  | { type: 'snapshot'; messages: Message[]; ended: SessionEndSummary | null }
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
  | { type: 'stopRequested' }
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
};

/** Adds or replaces messages by id and keeps them ordered by `seq`. */
function merge(messages: Message[], added: Message[]): Message[] {
  const byId = new Map(messages.map((m) => [m.id, m]));
  for (const message of added) byId.set(message.id, message);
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
    },
  ];
}

type Handlers = {
  [T in ConversationAction['type']]: (
    state: ConversationState,
    action: Extract<ConversationAction, { type: T }>,
  ) => ConversationState;
};

/** One small function per action (keeps each transition readable). */
const HANDLERS: Handlers = {
  loaded: (state, { messages }) => ({ ...state, messages: merge(state.messages, messages) }),
  joined: (state) => ({
    ...state,
    status: state.live === null ? 'ready' : 'replying',
    reconnecting: false,
    error: null,
  }),
  snapshot: (state, { messages, ended }) => ({
    ...state,
    messages: [...messages].sort((a, b) => a.seq - b.seq),
    live: null,
    pending: null,
    stopping: false,
    ended: ended ?? state.ended,
  }),
  disconnected: (state) => ({
    ...state,
    status: 'connecting',
    live: null,
    pending: null,
    stopping: false,
    reconnecting: true,
  }),
  audioSent: (state) => ({ ...state, status: 'replying', pending: { text: null }, error: null }),
  transcript: (state, { text }) => ({ ...state, status: 'replying', pending: { text } }),
  accepted: (state, { message }) => ({
    ...state,
    status: 'replying',
    messages: merge(state.messages, [message]),
    live: '',
    pending: null,
    error: null,
  }),
  delta: (state, { text }) => ({ ...state, status: 'replying', live: (state.live ?? '') + text }),
  done: (state, action) => ({
    ...state,
    status: 'ready',
    live: null,
    pending: null,
    stopping: false,
    messages: merge(state.messages, finalReply(state, action)),
  }),
  stopRequested: (state) => (state.status === 'replying' ? { ...state, stopping: true } : state),
  endRequested: (state) => (state.ended ? state : { ...state, ending: true, error: null }),
  // A reply still on screen stays as stopped (the gateway stops it before ending).
  ended: (state, { durationSec, turnCount }) => ({
    ...state,
    status: 'ready',
    live: null,
    pending: null,
    stopping: false,
    ending: false,
    ended: { durationSec, turnCount },
  }),
  error: (state, { code }) => ({
    ...state,
    status: state.status === 'connecting' ? 'error' : 'ready',
    live: null,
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
