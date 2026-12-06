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
    state = run(
      [{ type: 'done', message: message(3, 'partner', 'Hi there!'), state: 'complete', at: 'now' }],
      state,
    );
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
  it('Dừng: the text shown so far stays as a stopped reply (US2)', () => {
    let state = run([
      { type: 'joined' },
      { type: 'accepted', message: message(2, 'learner', 'tell me a story') },
      { type: 'delta', text: 'Once upon ' },
      { type: 'stopRequested' },
    ]);
    assert.equal(state.stopping, true);
    state = run(
      [{ type: 'done', message: null, state: 'stopped', at: '2026-12-05T08:01:00.000Z' }],
      state,
    );
    const last = state.messages.at(-1);
    assert.equal(last.content, 'Once upon');
    assert.equal(last.state, 'stopped');
    assert.equal(last.seq, 3);
    assert.equal(state.status, 'ready');
  });

  it('the stored stopped reply wins over the text shown', () => {
    const stored = message(3, 'partner', 'Once upon a', 'stopped');
    const state = run([
      { type: 'accepted', message: message(2, 'learner', 'x') },
      { type: 'delta', text: 'Once' },
      { type: 'done', message: stored, state: 'stopped', at: 'now' },
    ]);
    assert.deepEqual(state.messages.at(-1), stored);
  });

  it('Dừng outside a reply is ignored', () => {
    assert.equal(run([{ type: 'joined' }, { type: 'stopRequested' }]).stopping, false);
  });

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

describe('reduceConversation — ending (T065, US4)', () => {
  it('Kết thúc → ending, then session:ended makes it read-only with the summary', () => {
    let state = run([{ type: 'joined' }, { type: 'endRequested' }]);
    assert.equal(state.ending, true);
    state = run([{ type: 'ended', durationSec: 342, turnCount: 3 }], state);
    assert.equal(state.ending, false);
    assert.deepEqual(state.ended, { durationSec: 342, turnCount: 3 });
  });

  it('ending during a reply clears the live text', () => {
    const state = run([
      { type: 'joined' },
      { type: 'accepted', message: message(2, 'learner', 'x') },
      { type: 'delta', text: 'Once' },
      {
        type: 'done',
        message: message(3, 'partner', 'Once', 'stopped'),
        state: 'stopped',
        at: 'now',
      },
      { type: 'ended', durationSec: 10, turnCount: 1 },
    ]);
    assert.equal(state.live, null);
    assert.equal(state.messages.at(-1).state, 'stopped');
  });

  it('a failed end lets the learner try again', () => {
    const state = run([
      { type: 'joined' },
      { type: 'endRequested' },
      { type: 'error', code: 'UPSTREAM_UNAVAILABLE' },
    ]);
    assert.equal(state.ending, false);
    assert.equal(state.ended, null);
    assert.equal(state.error, 'UPSTREAM_UNAVAILABLE');
  });

  it('Kết thúc again after the end changes nothing', () => {
    const ended = run([{ type: 'ended', durationSec: 5, turnCount: 0 }]);
    assert.equal(run([{ type: 'endRequested' }], ended), ended);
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
