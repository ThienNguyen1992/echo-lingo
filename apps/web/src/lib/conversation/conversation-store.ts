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
  /** Code of the last error (Vietnamese text chosen by the screen); null when none. */
  error: string | null;
}

export type ConversationAction =
  | { type: 'loaded'; messages: Message[] }
  | { type: 'joined' }
  | { type: 'disconnected' }
  | { type: 'accepted'; message: Message }
  | { type: 'delta'; text: string }
  | { type: 'done'; message: Message | null }
  | { type: 'error'; code: string }
  | { type: 'dismissError' };

export const INITIAL_CONVERSATION: ConversationState = {
  status: 'connecting',
  messages: [],
  live: null,
  error: null,
};

/** Adds or replaces messages by id and keeps them ordered by `seq`. */
function merge(messages: Message[], added: Message[]): Message[] {
  const byId = new Map(messages.map((m) => [m.id, m]));
  for (const message of added) byId.set(message.id, message);
  return [...byId.values()].sort((a, b) => a.seq - b.seq);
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
    error: null,
  }),
  disconnected: (state) => ({ ...state, status: 'connecting', live: null }),
  accepted: (state, { message }) => ({
    ...state,
    status: 'replying',
    messages: merge(state.messages, [message]),
    live: '',
    error: null,
  }),
  delta: (state, { text }) => ({ ...state, status: 'replying', live: (state.live ?? '') + text }),
  done: (state, { message }) => ({
    ...state,
    status: 'ready',
    live: null,
    messages: message ? merge(state.messages, [message]) : state.messages,
  }),
  error: (state, { code }) => ({
    ...state,
    status: state.status === 'connecting' ? 'error' : 'ready',
    live: null,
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
