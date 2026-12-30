// T026 (feature 012): card state from events, replaced on reload, four lines present.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  createConversationStore,
  reduceConversation,
  INITIAL_CONVERSATION,
} from '../conversation/conversation-store.ts';

import {
  applyCorrections,
  cardLines,
  hiddenLine,
  highlightWrong,
  mergeCards,
  withDoubts,
  withHidden,
} from './cards.ts';

const CARD = {
  id: 'c-1',
  messageId: 'm-2',
  kind: 'grammar',
  category: 'tense',
  said: 'Yesterday I go to the supermarket.',
  wrong: 'I go',
  corrected: 'Yesterday I went to the supermarket.',
  natural: 'I went grocery shopping yesterday.',
  explanationVi: 'Dùng quá khứ đơn khi nói về việc đã xảy ra.',
  dismissed: false,
};
const message = (seq, author, content, extra = {}) => ({
  id: `m-${seq}`,
  seq,
  author,
  content,
  state: 'complete',
  createdAt: '2026-12-05T08:00:00.000Z',
  corrections: [],
  videos: [],
  videoOffer: null,
  ...extra,
});
const event = { messageId: 'm-2', cards: [CARD], hiddenCount: 0, doubts: [] };
const run = (actions, state = INITIAL_CONVERSATION) => actions.reduce(reduceConversation, state);

describe('applyCorrections', () => {
  const messages = [message(1, 'partner', 'Hi!'), message(2, 'learner', CARD.said)];

  it('puts the cards on the learner message they belong to', () => {
    const next = applyCorrections(messages, event);
    assert.deepEqual(next[1].corrections, [CARD]);
    assert.deepEqual(next[0].corrections, []);
  });

  it('changes nothing for a message that is not there', () => {
    assert.deepEqual(applyCorrections(messages, { ...event, messageId: 'other' }), messages);
  });

  it('shows a card once even when the event arrives twice (two tabs, a reconnect)', () => {
    const once = applyCorrections(messages, event);
    assert.equal(applyCorrections(once, event)[1].corrections.length, 1);
  });

  it('reads a message from an older payload that has no corrections', () => {
    const old = [{ ...messages[1], corrections: undefined }];
    assert.equal(applyCorrections(old, event)[0].corrections.length, 1);
  });

  it('merges by id, keeping the cards already shown first', () => {
    const other = { ...CARD, id: 'c-2' };
    assert.deepEqual(
      mergeCards([CARD], [CARD, other]).map((c) => c.id),
      ['c-1', 'c-2'],
    );
  });
});

describe('cardLines', () => {
  it('has the four lines in order: said, corrected, more natural, why', () => {
    const lines = cardLines(CARD);
    assert.deepEqual(
      lines.map((l) => l.label),
      ['Bạn nói', 'Đúng là', 'Tự nhiên hơn', 'Vì sao'],
    );
    assert.deepEqual(
      lines.map((l) => l.text),
      [CARD.said, CARD.corrected, CARD.natural, CARD.explanationVi],
    );
  });

  it('names the word to practise instead of a corrected sentence for pronunciation', () => {
    const lines = cardLines({ ...CARD, kind: 'pronunciation', corrected: 'three' });
    assert.deepEqual(
      lines.map((l) => [l.label, l.text]),
      [
        ['Bạn nói', CARD.said],
        ['Từ cần luyện', 'three'],
        ['Vì sao', CARD.explanationVi],
      ],
    );
  });

  it('marks the English lines as English and the explanation as Vietnamese', () => {
    assert.deepEqual(
      cardLines(CARD).map((l) => l.lang),
      ['en', 'en', 'en', 'vi'],
    );
  });
});

describe('highlightWrong', () => {
  it('cuts the sentence around the wrong fragment', () => {
    assert.deepEqual(highlightWrong(CARD.said, 'I go'), [
      'Yesterday ',
      'I go',
      ' to the supermarket.',
    ]);
  });

  it('ignores case and keeps the learner spelling', () => {
    assert.deepEqual(highlightWrong('yesterday i go home', 'I Go'), [
      'yesterday ',
      'i go',
      ' home',
    ]);
  });

  it('leaves the sentence whole when the fragment is not in it', () => {
    assert.deepEqual(highlightWrong('Hello there', 'xyz'), ['Hello there', '', '']);
  });
});

describe('cards in the conversation state', () => {
  const base = [
    { type: 'loaded', messages: [message(1, 'partner', 'Hi!')] },
    { type: 'joined' },
    { type: 'accepted', message: message(2, 'learner', CARD.said) },
    { type: 'delta', text: 'Oh, nice!' },
  ];

  it('the corrections event puts the card under the learner message before done', () => {
    const state = run([...base, { type: 'corrections', event }]);
    assert.deepEqual(state.messages[1].corrections, [CARD]);
    assert.equal(state.status, 'replying'); // the composer is not touched by the card
    assert.equal(state.live, 'Oh, nice!');
  });

  it('keeps the card when the reply is stored afterwards', () => {
    const state = run([
      ...base,
      { type: 'corrections', event },
      { type: 'done', message: message(3, 'partner', 'Oh, nice!'), state: 'complete', at: 'x' },
    ]);
    assert.equal(state.messages.length, 3);
    assert.deepEqual(state.messages[1].corrections, [CARD]);
    assert.equal(state.status, 'ready');
  });

  it('the same message arriving again without cards does not wipe the ones shown', () => {
    const state = run([
      ...base,
      { type: 'corrections', event },
      { type: 'accepted', message: message(2, 'learner', CARD.said) },
    ]);
    assert.deepEqual(state.messages[1].corrections, [CARD]);
  });

  it('a reload replaces the list with what is stored, cards included', () => {
    const stored = [
      message(1, 'partner', 'Hi!'),
      message(2, 'learner', CARD.said, { corrections: [CARD] }),
    ];
    const state = run(
      [{ type: 'snapshot', messages: stored, ended: null }],
      run([...base, { type: 'corrections', event: { ...event, cards: [{ ...CARD, id: 'old' }] } }]),
    );
    assert.deepEqual(state.messages[1].corrections, [CARD]);
  });

  it('works through the store like the screen does', () => {
    const store = createConversationStore();
    store.dispatch({ type: 'accepted', message: message(2, 'learner', CARD.said) });
    store.dispatch({ type: 'corrections', event });
    assert.equal(store.getSnapshot().messages[0].corrections.length, 1);
  });
});

describe('hidden mistakes (Accuracy First, FR-014)', () => {
  it('says how many more were saved, and nothing when none were', () => {
    assert.equal(hiddenLine(1), 'Còn 1 lỗi đã lưu');
    assert.equal(hiddenLine(3), 'Còn 3 lỗi đã lưu');
    assert.equal(hiddenLine(0), null);
  });

  it('keeps the count per message; zero removes it; the same event twice changes nothing', () => {
    const one = withHidden({}, { messageId: 'm-2', cards: [CARD], hiddenCount: 1, doubts: [] });
    assert.deepEqual(one, { 'm-2': 1 });
    assert.deepEqual(
      withHidden(one, { messageId: 'm-2', cards: [CARD], hiddenCount: 1, doubts: [] }),
      one,
    );
    assert.deepEqual(
      withHidden(one, { messageId: 'm-9', cards: [CARD], hiddenCount: 2, doubts: [] }),
      {
        'm-2': 1,
        'm-9': 2,
      },
    );
    assert.deepEqual(
      withHidden(one, { messageId: 'm-2', cards: [CARD], hiddenCount: 0, doubts: [] }),
      {},
    );
  });

  it('keeps the doubts of each message, and not an empty list', () => {
    const event = { messageId: 'm-2', cards: [], hiddenCount: 0, doubts: ['the coffee'] };
    const one = withDoubts({}, event);
    assert.deepEqual(one, { 'm-2': ['the coffee'] });
    assert.equal(withDoubts(one, { ...event, messageId: 'm-9', doubts: [] }), one);
  });

  it('the store keeps the count with the cards', () => {
    const state = run([
      {
        type: 'loaded',
        messages: [message(1, 'partner', 'Hi!'), message(2, 'learner', CARD.said)],
      },
      {
        type: 'corrections',
        event: { messageId: 'm-2', cards: [CARD], hiddenCount: 2, doubts: [] },
      },
    ]);
    assert.deepEqual(state.hiddenCards, { 'm-2': 2 });
    assert.equal(state.messages[1].corrections.length, 1);
  });
});
