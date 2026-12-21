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

  it('a recording that could not be sent after an interruption shows the hint and keeps the reply running', () => {
    const state = run([
      { type: 'accepted', message: message(2, 'learner', 'x') },
      { type: 'delta', text: 'Once' },
      { type: 'stopRequested' },
      { type: 'interruptBusy' },
    ]);
    assert.equal(state.error, 'REPLY_IN_PROGRESS');
    assert.equal(state.status, 'replying');
    assert.equal(state.live, 'Once');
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

const a = message(1, 'partner', 'Hi!');
const b = message(2, 'learner', 'Hello');
const c = message(3, 'partner', 'Nice to meet you');

describe('reduceConversation — reconnecting (T072, US6)', () => {
  it('a drop turns the banner on and sending off; joining again turns them back', () => {
    let state = run([{ type: 'loaded', messages: [a] }, { type: 'joined' }]);
    assert.equal(state.reconnecting, false);
    state = run([{ type: 'disconnected' }], state);
    assert.equal(state.reconnecting, true);
    assert.equal(state.status, 'connecting');
    state = run([{ type: 'joined' }], state);
    assert.equal(state.reconnecting, false);
    assert.equal(state.status, 'ready');
  });

  it('the snapshot replaces the list: nothing missing, nothing twice', () => {
    const state = run([
      { type: 'loaded', messages: [a, b] },
      { type: 'joined' },
      { type: 'disconnected' },
      // A reply stored while the screen was away, and the learner message shown again.
      { type: 'snapshot', messages: [c, a, b], ended: null },
      { type: 'joined' },
    ]);
    assert.deepEqual(
      state.messages.map((m) => m.id),
      [a.id, b.id, c.id],
    );
  });
});

describe('reduceConversation — snapshot after a reconnection (T072, US6)', () => {
  it('a live reply is dropped on disconnect and restored from the snapshot as stored', () => {
    const stopped = message(3, 'partner', 'Once upon', 'stopped');
    let state = run([
      { type: 'loaded', messages: [a] },
      { type: 'joined' },
      { type: 'accepted', message: b },
      { type: 'delta', text: 'Once upon' },
    ]);
    assert.equal(state.live, 'Once upon');
    state = run([{ type: 'disconnected' }], state);
    assert.equal(state.live, null);
    state = run(
      [{ type: 'snapshot', messages: [a, b, stopped], ended: null }, { type: 'joined' }],
      state,
    );
    assert.deepEqual(
      state.messages.map((m) => [m.seq, m.state]),
      [
        [1, 'complete'],
        [2, 'complete'],
        [3, 'stopped'],
      ],
    );
    assert.equal(state.status, 'ready');
  });

  it('a local stopped reply is replaced by the stored one (no duplicate)', () => {
    const local = { ...message(3, 'partner', 'Once', 'stopped'), id: 'local-stopped-3' };
    const stored = message(3, 'partner', 'Once upon', 'stopped');
    const state = run([
      { type: 'loaded', messages: [a, b, local] },
      { type: 'snapshot', messages: [a, b, stored], ended: null },
    ]);
    assert.equal(state.messages.length, 3);
    assert.equal(state.messages.at(-1).content, 'Once upon');
  });

  it('a snapshot of an ended conversation makes the screen read-only', () => {
    const state = run([
      { type: 'joined' },
      { type: 'snapshot', messages: [a], ended: { durationSec: 12, turnCount: 1 } },
    ]);
    assert.deepEqual(state.ended, { durationSec: 12, turnCount: 1 });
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

describe('a spoken turn (feature 004, T036)', () => {
  it('shows "recognising", then the transcript, then the stored learner message in its place', () => {
    let state = run([{ type: 'joined' }, { type: 'audioSent' }]);
    assert.equal(state.status, 'replying');
    assert.deepEqual(state.pending, { text: null });

    state = run([{ type: 'transcript', text: 'I like football' }], state);
    assert.deepEqual(state.pending, { text: 'I like football' });
    assert.equal(state.messages.length, 0);

    state = run([{ type: 'accepted', message: message(2, 'learner', 'I like football') }], state);
    assert.equal(state.pending, null);
    assert.deepEqual(
      state.messages.map((m) => m.content),
      ['I like football'],
    );
    assert.equal(state.live, '');
  });

  it('forgets the recognised text when the connection drops, an error comes or the reply ends', () => {
    const speaking = run([{ type: 'joined' }, { type: 'audioSent' }]);
    for (const action of [
      { type: 'disconnected' },
      { type: 'error', code: 'STT_UNAVAILABLE' },
      { type: 'done', message: null, state: 'stopped', at: '2026-12-10T08:00:00.000Z' },
      { type: 'ended', durationSec: 5, turnCount: 1 },
      { type: 'snapshot', messages: [], ended: null },
    ]) {
      assert.equal(run([action], speaking).pending, null, action.type);
    }
    // An error leaves the screen usable again (typing and speaking), not stuck on "replying".
    assert.equal(run([{ type: 'error', code: 'STT_UNAVAILABLE' }], speaking).status, 'ready');
  });
});

describe('spoken replies (feature 004, T055)', () => {
  const speaking = () =>
    run([
      { type: 'joined' },
      { type: 'accepted', message: message(2, 'learner', 'hello') },
      { type: 'sentence', index: 0, text: 'Nice to meet you!' },
      { type: 'sentenceAudio', index: 0, ok: true },
      { type: 'sentence', index: 1, text: 'What do you do?' },
    ]);

  it('collects the sentences and their audio while the reply is written', () => {
    const state = speaking();
    assert.deepEqual(state.speech.sentences, [
      { text: 'Nice to meet you!', audio: 'ok' },
      { text: 'What do you do?', audio: 'pending' },
    ]);
    assert.equal(state.speech.messageId, null);
  });

  it('shows which sentence is heard, and keeps it after the reply is stored', () => {
    let state = reduceConversation(speaking(), { type: 'speaking', index: 1 });
    assert.equal(state.speech.speaking, 1);
    state = reduceConversation(state, {
      type: 'done',
      message: message(3, 'partner', 'Nice to meet you! What do you do?'),
      state: 'complete',
      at: 'now',
    });
    assert.equal(state.speech.messageId, 'm-3');
    assert.equal(state.speech.speaking, 1);
    assert.equal(state.speech.finished, true);
  });

  it('removes the highlight once the sound goes quiet, keeping the sentences and their marks', () => {
    let state = reduceConversation(speaking(), { type: 'speaking', index: 1 });
    state = reduceConversation(state, {
      type: 'done',
      message: message(3, 'partner', 'x'),
      state: 'complete',
      at: 'now',
    });
    const quiet = reduceConversation(state, { type: 'speaking', index: null });
    assert.equal(quiet.speech.speaking, null);
    assert.equal(quiet.speech.sentences.length, 2);
  });

  it('keeps the sentences between two sentences while the reply is still coming', () => {
    const state = reduceConversation(speaking(), { type: 'speaking', index: null });
    assert.equal(state.speech.sentences.length, 2);
    assert.equal(state.speech.speaking, null);
  });

  it('marks a sentence without audio and shows the note only once', () => {
    let state = reduceConversation(speaking(), { type: 'sentenceAudio', index: 1, ok: false });
    assert.equal(state.speech.sentences[1].audio, 'none');
    assert.equal(state.voiceNote, 'show');
    state = reduceConversation(state, { type: 'dismissVoiceNote' });
    state = reduceConversation(state, { type: 'sentenceAudio', index: 0, ok: false });
    assert.equal(state.voiceNote, 'dismissed');
  });

  it('forgets the speech when a stopped reply has no stored message, or a new turn starts', () => {
    const stopped = reduceConversation(speaking(), {
      type: 'done',
      message: null,
      state: 'stopped',
      at: 'now',
    });
    assert.equal(stopped.speech, null);
    assert.equal(reduceConversation(speaking(), { type: 'speechCleared' }).speech, null);
    assert.equal(
      reduceConversation(speaking(), {
        type: 'accepted',
        message: message(4, 'learner', 'next'),
      }).speech,
      null,
    );
  });

  it('plays a stored message again: replay sentences belong to that message', () => {
    let state = run([{ type: 'joined' }, { type: 'replayStarted', messageId: 'm-1' }]);
    state = run(
      [
        { type: 'sentence', index: 0, text: 'Hi!' },
        { type: 'sentenceAudio', index: 0, ok: true },
        { type: 'speechFinished' },
      ],
      state,
    );
    assert.equal(state.speech.messageId, 'm-1');
    assert.equal(state.speech.finished, true);
  });

  it('tracks a locked sound and clears everything when the connection drops', () => {
    let state = reduceConversation(speaking(), { type: 'soundBlocked', blocked: true });
    assert.equal(state.soundBlocked, true);
    state = reduceConversation(state, { type: 'disconnected' });
    assert.equal(state.speech, null);
    assert.equal(state.soundBlocked, false);
  });
});

describe('request to repeat (feature 004, T065)', () => {
  const notice = {
    text: 'Could you say that again?',
    audioBase64: null,
    mime: 'audio/ogg',
    attempts: 1,
  };

  it('shows a temporary notice and frees the screen: no message, no reply', () => {
    const state = run([{ type: 'joined' }, { type: 'audioSent' }, { type: 'repeat', notice }]);
    assert.deepEqual(state.repeat, notice);
    assert.equal(state.status, 'ready');
    assert.equal(state.pending, null);
    assert.equal(state.messages.length, 0);
  });

  it('is cleared by the next recording, a typed turn, a snapshot or a lost connection', () => {
    const shown = run([{ type: 'joined' }, { type: 'repeat', notice }]);
    assert.equal(reduceConversation(shown, { type: 'audioSent' }).repeat, null);
    assert.equal(reduceConversation(shown, { type: 'speechCleared' }).repeat, null);
    assert.equal(
      reduceConversation(shown, { type: 'snapshot', messages: [], ended: null }).repeat,
      null,
    );
    assert.equal(reduceConversation(shown, { type: 'disconnected' }).repeat, null);
  });
});

describe('target words (feature 005, T045)', () => {
  it('loads usedWords from detail, merges vocabUsed idempotently, and stores targetWords on end', () => {
    let state = run([
      {
        type: 'loaded',
        messages: [message(1, 'partner', 'Welcome!')],
        usedWords: ['menu'],
      },
      { type: 'joined' },
    ]);
    assert.deepEqual(state.usedWords, ['menu']);

    state = run([{ type: 'vocabUsed', words: ['menu', 'reservation'] }], state);
    assert.deepEqual(state.usedWords, ['menu', 'reservation']);

    // Repeating an already-used word does not duplicate it.
    state = run([{ type: 'vocabUsed', words: ['reservation'] }], state);
    assert.deepEqual(state.usedWords, ['menu', 'reservation']);

    state = run(
      [
        {
          type: 'snapshot',
          messages: [message(1, 'partner', 'Welcome!')],
          ended: null,
          usedWords: ['menu', 'reservation', 'bill'],
        },
      ],
      state,
    );
    assert.deepEqual(state.usedWords, ['menu', 'reservation', 'bill']);

    state = run(
      [{ type: 'ended', durationSec: 42, turnCount: 2, targetWords: { used: 3, total: 6 } }],
      state,
    );
    assert.deepEqual(state.ended, {
      durationSec: 42,
      turnCount: 2,
      targetWords: { used: 3, total: 6 },
    });
  });
});

// T029 (feature 006): video cards arrive with the reply being written and stay with the stored reply.
describe('video cards', () => {
  const CARD = {
    id: 'c-1',
    videoId: 'dQw4w9WgXcQ',
    title: 'How pho is made',
    channel: 'Street Food Hanoi',
    durationSec: 412,
    thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    hasCaptions: true,
    followedUp: false,
  };

  it('keeps the cards with the live reply, then with the stored reply', () => {
    let state = run([
      { type: 'joined' },
      { type: 'accepted', message: message(2, 'learner', 'Yes, please.') },
      { type: 'delta', text: 'Great choice! ' },
      { type: 'videos', cards: [CARD] },
    ]);
    assert.deepEqual(state.liveVideos, [CARD]);
    state = run(
      [
        { type: 'delta', text: 'Here you go.' },
        {
          type: 'done',
          message: { ...message(3, 'partner', 'Great choice! Here you go.'), videos: [CARD] },
          state: 'complete',
          at: 'now',
        },
      ],
      state,
    );
    assert.deepEqual(state.liveVideos, []);
    assert.deepEqual(state.messages.at(-1)?.videos, [CARD]);
  });

  it('shows the same cards once when the event comes again (another tab, a reconnect)', () => {
    const state = run([
      { type: 'videos', cards: [CARD] },
      { type: 'videos', cards: [CARD] },
    ]);
    assert.deepEqual(state.liveVideos, [CARD]);
  });

  it('keeps the cards of a stored message when the same message comes without them', () => {
    const withCards = { ...message(3, 'partner', 'Here you go.'), videos: [CARD] };
    const state = run([
      { type: 'loaded', messages: [withCards] },
      { type: 'loaded', messages: [message(3, 'partner', 'Here you go.')] },
    ]);
    assert.deepEqual(state.messages[0]?.videos, [CARD]);
  });

  it('drops live cards when the next message starts, the connection drops or an error ends the reply', () => {
    for (const action of [
      { type: 'accepted', message: message(4, 'learner', 'next') },
      { type: 'disconnected' },
      { type: 'error', code: 'LLM_UNAVAILABLE' },
      { type: 'snapshot', messages: [], ended: null },
    ]) {
      const state = run([{ type: 'videos', cards: [CARD] }, action]);
      assert.deepEqual(state.liveVideos, [], action.type);
    }
  });

  it('loses the live cards of a reply stopped before it was stored (the server keeps none)', () => {
    const state = run([
      { type: 'accepted', message: message(2, 'learner', 'Yes') },
      { type: 'delta', text: 'Sure' },
      { type: 'videos', cards: [CARD] },
      { type: 'done', message: null, state: 'stopped', at: 'now' },
    ]);
    assert.deepEqual(state.liveVideos, []);
    assert.deepEqual(state.messages.at(-1)?.videos, []);
  });
});

// T027 (feature 007): the picture cards follow the same life as the video cards.
const PICTURE = {
  id: '33333333-3333-4333-8333-333333333333',
  kind: 'stock',
  provider: 'unsplash',
  url: 'https://images.unsplash.com/photo-1?w=1080',
  thumbUrl: 'https://images.unsplash.com/photo-1?w=400',
  width: 4000,
  height: 2667,
  alt: 'Waves on a sandy beach',
  photographer: 'Lan Pham',
  photographerUrl: 'https://unsplash.com/@lanpham',
  pageUrl: 'https://unsplash.com/photos/abc',
  subject: 'My Khe beach',
  kept: true,
};

describe('conversation store: picture cards', () => {
  it('keeps the cards with the live reply, then with the stored reply', () => {
    let state = run([
      { type: 'joined' },
      { type: 'accepted', message: message(2, 'learner', 'I want to visit Da Nang.') },
      { type: 'delta', text: 'Let me show you a picture! ' },
      { type: 'images', cards: [PICTURE] },
    ]);
    assert.deepEqual(state.liveImages, [PICTURE]);
    state = run(
      [
        { type: 'delta', text: 'Here you go.' },
        {
          type: 'done',
          message: {
            ...message(3, 'partner', 'Let me show you a picture! Here you go.'),
            images: [PICTURE],
          },
          state: 'complete',
          at: 'now',
        },
      ],
      state,
    );
    assert.deepEqual(state.liveImages, []);
    assert.deepEqual(state.messages.at(-1)?.images, [PICTURE]);
  });

  it('keeps the cards of a stored message when the same message comes without them', () => {
    const withCards = { ...message(3, 'partner', 'Here you go.'), images: [PICTURE] };
    const state = run([
      { type: 'loaded', messages: [withCards] },
      { type: 'loaded', messages: [message(3, 'partner', 'Here you go.')] },
    ]);
    assert.deepEqual(state.messages[0]?.images, [PICTURE]);
  });

  it('drops live cards when the next message starts, the connection drops or an error ends the reply', () => {
    for (const action of [
      { type: 'accepted', message: message(4, 'learner', 'next') },
      { type: 'disconnected' },
      { type: 'error', code: 'LLM_UNAVAILABLE' },
      { type: 'snapshot', messages: [], ended: null },
    ]) {
      const state = run([{ type: 'images', cards: [PICTURE] }, action]);
      assert.deepEqual(state.liveImages, [], action.type);
    }
  });

  it('loses the live cards of a reply stopped before it was stored (the server keeps none)', () => {
    const state = run([
      { type: 'accepted', message: message(2, 'learner', 'Da Nang') },
      { type: 'delta', text: 'Sure' },
      { type: 'images', cards: [PICTURE] },
      { type: 'done', message: null, state: 'stopped', at: 'now' },
    ]);
    assert.deepEqual(state.liveImages, []);
    assert.deepEqual(state.messages.at(-1)?.images, []);
  });
});

const guidedPlan = (over = {}) => ({
  lengthMin: 10,
  role: 'partner',
  stage: 'warmup',
  stageIndex: 1,
  stageTurns: 1,
  stageStartedAt: '2026-12-21T10:00:30.000Z',
  startedAt: '2026-12-21T10:00:00.000Z',
  endsAt: '2026-12-21T10:10:00.000Z',
  warmupSkipped: false,
  hostTurnDue: null,
  practice: null,
  ...over,
});

describe('conversation store: guided plan (feature 009)', () => {
  const plan = guidedPlan;
  const at = (iso) => Date.parse(iso);

  it('starts with no plan, and loads the stored one', () => {
    assert.equal(INITIAL_CONVERSATION.plan, null);
    const state = run([{ type: 'loaded', messages: [], plan: plan() }]);
    assert.equal(state.plan.stage, 'warmup');
    assert.equal(run([{ type: 'loaded', messages: [], plan: null }]).plan, null);
  });

  it('takes the plan of mc:state and the skew between the service clock and this page', () => {
    const state = run([
      {
        type: 'mcState',
        plan: plan(),
        serverNow: '2026-12-21T10:00:30.000Z',
        receivedAt: at('2026-12-21T10:00:00.000Z'),
      },
    ]);
    assert.equal(state.plan.stageTurns, 1);
    assert.equal(state.planSkew, 30_000);
  });

  it('moves forward with a newer plan, and ignores an older one', () => {
    const received = (p) => ({
      type: 'mcState',
      plan: p,
      serverNow: '2026-12-21T10:01:00.000Z',
      receivedAt: 0,
    });
    let state = run([received(plan({ stage: 'main', stageIndex: 2, stageTurns: 2 }))]);
    state = run([received(plan({ stage: 'warmup', stageIndex: 1, stageTurns: 2 }))], state);
    assert.equal(state.plan.stage, 'main');
    state = run([received(plan({ stage: 'main', stageIndex: 2, stageTurns: 1 }))], state);
    assert.equal(state.plan.stageTurns, 2);
    state = run([received(plan({ stage: 'main', stageIndex: 2, stageTurns: 3 }))], state);
    assert.equal(state.plan.stageTurns, 3);
  });

  it('accepts the same position with a change (a skip, a due host turn)', () => {
    const received = (p) => ({
      type: 'mcState',
      plan: p,
      serverNow: '2026-12-21T10:01:00.000Z',
      receivedAt: 0,
    });
    const state = run([
      received(plan()),
      received(plan({ warmupSkipped: true })),
      received(plan({ warmupSkipped: true, hostTurnDue: 'feedback' })),
    ]);
    assert.equal(state.plan.warmupSkipped, true);
    assert.equal(state.plan.hostTurnDue, 'feedback');
  });
});

describe('conversation store: guided plan and reconnection (feature 009)', () => {
  const plan = guidedPlan;

  it('does not let the stored plan overwrite a newer one that arrived over the socket', () => {
    const state = run([
      {
        type: 'mcState',
        plan: plan({ stage: 'main', stageIndex: 2 }),
        serverNow: '2026-12-21T10:01:00.000Z',
        receivedAt: 0,
      },
      { type: 'loaded', messages: [], plan: plan() },
    ]);
    assert.equal(state.plan.stage, 'main');
  });

  it('refreshes the plan from the stored session after a reconnection, but never goes back', () => {
    const base = run([
      {
        type: 'mcState',
        plan: plan({ stage: 'main', stageIndex: 2 }),
        serverNow: '2026-12-21T10:01:00.000Z',
        receivedAt: 0,
      },
    ]);
    const forward = run(
      [
        {
          type: 'snapshot',
          messages: [],
          ended: null,
          plan: plan({ stage: 'feedback', stageIndex: 3, stageTurns: 0 }),
        },
      ],
      base,
    );
    assert.equal(forward.plan.stage, 'feedback');
    const back = run([{ type: 'snapshot', messages: [], ended: null, plan: plan() }], forward);
    assert.equal(back.plan.stage, 'feedback');
  });

  it('keeps the plan when the session ends', () => {
    const state = run([
      {
        type: 'mcState',
        plan: plan({ stage: 'closing', stageIndex: 4 }),
        serverNow: '2026-12-21T10:09:30.000Z',
        receivedAt: 0,
      },
      { type: 'ended', durationSec: 590, turnCount: 7 },
    ]);
    assert.equal(state.plan.stage, 'closing');
    assert.equal(state.ended.turnCount, 7);
  });
});
