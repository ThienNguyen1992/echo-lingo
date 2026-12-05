// T037: the conversation screen's state. `npm test --workspace=web`
// (Node runs the TypeScript module directly: it only has type imports).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  createConversationStore,
  INITIAL_CONVERSATION,
  reduceConversation,
} from './conversation-store.ts';

const message = (seq, author, content, state = 'complete') => ({
  id: `m-${seq}`,
  seq,
  author,
  content,
  state,
  createdAt: '2026-12-05T08:00:00.000Z',
});

const run = (actions, state = INITIAL_CONVERSATION) => actions.reduce(reduceConversation, state);

describe('reduceConversation', () => {
  it('loads the stored messages and becomes ready once joined', () => {
    const state = run([
      { type: 'loaded', messages: [message(1, 'partner', 'Hi!')] },
      { type: 'joined' },
    ]);
    assert.equal(state.status, 'ready');
    assert.deepEqual(
      state.messages.map((m) => m.seq),
      [1],
    );
  });

  it('shows the learner message, then the reply growing, then the stored reply', () => {
    let state = run([
      { type: 'joined' },
      { type: 'accepted', message: message(2, 'learner', 'hello') },
    ]);
    assert.equal(state.status, 'replying');
    assert.equal(state.live, '');
    state = run(
      [
        { type: 'delta', text: 'Hi ' },
        { type: 'delta', text: 'there!' },
      ],
      state,
    );
    assert.equal(state.live, 'Hi there!');
    state = run([{ type: 'done', message: message(3, 'partner', 'Hi there!') }], state);
    assert.equal(state.status, 'ready');
    assert.equal(state.live, null);
    assert.deepEqual(
      state.messages.map((m) => m.author),
      ['learner', 'partner'],
    );
  });

  it('keeps each message once and in seq order, whatever the arrival order', () => {
    const state = run([
      { type: 'accepted', message: message(4, 'learner', 'b') },
      { type: 'loaded', messages: [message(1, 'partner', 'a'), message(4, 'learner', 'b')] },
      { type: 'accepted', message: message(4, 'learner', 'b') },
    ]);
    assert.deepEqual(
      state.messages.map((m) => m.seq),
      [1, 4],
    );
  });
});

describe('reduceConversation — stops and errors', () => {
  it('a reply stopped before any text adds no message', () => {
    const state = run([
      { type: 'accepted', message: message(2, 'learner', 'x') },
      { type: 'done', message: null },
    ]);
    assert.equal(state.messages.length, 1);
    assert.equal(state.status, 'ready');
  });

  it('an error ends the live reply and can be dismissed', () => {
    let state = run([
      { type: 'joined' },
      { type: 'accepted', message: message(2, 'learner', 'x') },
      { type: 'error', code: 'LLM_BLOCKED' },
    ]);
    assert.equal(state.status, 'ready');
    assert.equal(state.live, null);
    assert.equal(state.error, 'LLM_BLOCKED');
    state = run([{ type: 'dismissError' }], state);
    assert.equal(state.error, null);
  });

  it('an error before joining leaves the screen in error', () => {
    assert.equal(run([{ type: 'error', code: 'NOT_FOUND' }]).status, 'error');
  });
});

describe('createConversationStore', () => {
  it('notifies subscribers on every change until they unsubscribe', () => {
    const store = createConversationStore();
    let calls = 0;
    const unsubscribe = store.subscribe(() => calls++);
    store.dispatch({ type: 'joined' });
    unsubscribe();
    store.dispatch({ type: 'delta', text: 'x' });
    assert.equal(calls, 1);
    assert.equal(store.getSnapshot().live, 'x');
  });
});
