import type { CorrectionsEvent } from '@echo-lingo/contracts';
import { Logger } from '@nestjs/common';

import type { AnalysedMistake } from '../src/corrections/analysis-schema';
import { AnalysisFailed } from '../src/corrections/mistake-analyser';
import type { MistakeAnalyser } from '../src/corrections/mistake-analyser';
import { AccuracyFirstPolicy } from '../src/corrections/policies/accuracy-first.policy';
import { BalancedPolicy } from '../src/corrections/policies/balanced.policy';
import type { CorrectionPolicy } from '../src/corrections/policies/correction-policy';
import { PolicyRegistry } from '../src/corrections/policies/policy-registry';
import type { MessageRecord, MistakeRecord, SessionRecord } from '../src/persistence/records';
import { SpeakingEmitter } from '../src/turns/speaking-emitter';
import { AwaitCorrectionsStep } from '../src/turns/steps/await-corrections.step';
import { DeliverCorrectionsStep } from '../src/turns/steps/deliver-corrections.step';
import { StartAnalysisStep } from '../src/turns/steps/start-analysis.step';
import { newTurnContext } from '../src/turns/turn-step';
import type { TurnContext, TurnEmitter } from '../src/turns/turn-step';

import { InMemoryStore, InMemoryMistakeRepository } from './support/in-memory-repositories';

// T023, T066, T067 (feature 012, US1): the steps beside the reply, on fakes (no network, no database).

const SESSION_ID = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11';
const LEARNER_ID = '6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f';
const SAID = 'Yesterday I go to the supermarket.';

const TENSE: AnalysedMistake = {
  wrong: 'I go',
  corrected: 'Yesterday I went to the supermarket.',
  natural: 'I went grocery shopping yesterday.',
  explanationVi: 'Dùng quá khứ đơn.',
  kind: 'grammar',
  category: 'tense',
  rule: 'past simple for finished actions',
  changesMeaning: true,
};
const ARTICLE: AnalysedMistake = {
  ...TENSE,
  wrong: 'a apple',
  category: 'article',
  rule: null,
  changesMeaning: false,
};
const EARLIER_SESSION = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c12';
const EARLIER_SAID = 'Last week I meet my friend.';

function emitter(events: string[]): TurnEmitter & { cards: CorrectionsEvent[] } {
  const cards: CorrectionsEvent[] = [];
  return {
    cards,
    transcript: jest.fn(),
    accepted: jest.fn(),
    delta: (text) => void events.push(`delta:${text}`),
    sentence: jest.fn(),
    audio: (speech) => void events.push(`audio:${speech.index}`),
    repeat: jest.fn(),
    vocab: jest.fn(),
    videos: () => undefined,
    images: () => undefined,
    mc: () => undefined,
    ended: () => undefined,
    corrections: (event) => {
      cards.push(event);
      events.push('corrections');
    },
    done: () => void events.push('done'),
  };
}

function setup(
  find: () => Promise<AnalysedMistake[]>,
  doubts: string[] = [],
  policy: CorrectionPolicy = new BalancedPolicy(),
) {
  const store = new InMemoryStore();
  const mistakes = new InMemoryMistakeRepository(store);
  const policies = new PolicyRegistry([policy]);
  const analyse = jest.fn(async () => ({ mistakes: await find(), doubts }));
  const analyser = { analyse } as unknown as MistakeAnalyser;
  const start = new StartAnalysisStep(analyser, policies, mistakes);
  const deliver = new DeliverCorrectionsStep(policies, mistakes);
  const wait = new AwaitCorrectionsStep();
  const controller = new AbortController();
  const events: string[] = [];
  const emit = emitter(events);
  const context: TurnContext = {
    ...newTurnContext({
      session: { id: SESSION_ID, userId: 'u1', cefrLevel: 'B1' } as TurnContext['session'],
      body: {},
      signal: controller.signal,
      emit,
    }),
    learnerMessage: { id: LEARNER_ID, seq: 2, content: SAID } as MessageRecord,
    correctionMode: policy.mode,
  };
  return { store, mistakes, analyser, start, deliver, wait, controller, events, emit, context };
}

let logged: string[];
beforeEach(() => {
  logged = [];
  jest.spyOn(Logger.prototype, 'warn').mockImplementation((m) => void logged.push(String(m)));
});
afterEach(() => jest.restoreAllMocks());

describe('StartAnalysisStep', () => {
  it('starts the analysis and hands over at once, without waiting for it', async () => {
    let finish: (m: AnalysedMistake[]) => void = () => undefined;
    const t = setup(() => new Promise((resolve) => (finish = resolve)));
    const order: string[] = [];
    await t.start.handle(t.context, () => {
      order.push('next');
      return Promise.resolve();
    });
    expect(order).toEqual(['next']); // the chain went on while the analysis is still pending
    await new Promise(setImmediate);
    expect(t.analyser.analyse).toHaveBeenCalledWith(SAID, 'B1', [], undefined);
    finish([TENSE]);
    await expect(t.context.analysis).resolves.toEqual({ ok: true, mistakes: [TENSE], doubts: [] });
  });

  it('turns a failed analysis into a result, never a rejection, and logs no text', async () => {
    const t = setup(() => Promise.reject(new AnalysisFailed('timeout')));
    await t.start.handle(t.context, () => Promise.resolve());
    await expect(t.context.analysis).resolves.toEqual({ ok: false });
    expect(logged.join('\n')).toContain('timeout');
    expect(logged.join('\n')).not.toContain('supermarket');
  });

  it('gives the analysis the rules of earlier sessions (feature 016) and the question before', async () => {
    const t = setup(() => Promise.resolve([]));
    const read = jest.spyOn(t.mistakes, 'earlierRules').mockResolvedValue(['a before a noun']);
    t.context.history = [{ role: 'partner', text: 'Nice! What did you do?' }];
    await t.start.handle(t.context, () => Promise.resolve());
    await t.context.analysis;
    expect(read).toHaveBeenCalledWith('u1', SESSION_ID);
    expect(t.analyser.analyse).toHaveBeenCalledWith(
      SAID,
      'B1',
      ['a before a noun'],
      'What did you do?',
    );
  });

  it.each([
    ['fail', () => Promise.reject(new Error(`db down for ${SAID}`))],
    ['are late', () => new Promise<never>(() => undefined)],
  ])('analyses without the earlier rules when they %s', async (_name, rules) => {
    const t = setup(() => Promise.resolve([TENSE]));
    jest.spyOn(t.mistakes, 'earlierRules').mockImplementation(rules);
    const started = Date.now();
    await t.start.handle(t.context, () => Promise.resolve());
    await expect(t.context.analysis).resolves.toEqual({ ok: true, mistakes: [TENSE], doubts: [] });
    expect(Date.now() - started).toBeLessThan(300);
    expect(t.analyser.analyse).toHaveBeenCalledWith(SAID, 'B1', [], undefined);
    expect(logged.join('\n')).not.toContain('supermarket');
  });

  it('starts nothing without a mode or when the mode has no policy', async () => {
    const t = setup(() => Promise.resolve([]));
    t.context.correctionMode = undefined;
    await t.start.handle(t.context, () => Promise.resolve());
    t.context.correctionMode = 'no_such_mode' as never;
    await t.start.handle(t.context, () => Promise.resolve());
    expect(t.analyser.analyse).not.toHaveBeenCalled();
    expect(t.context.analysis).toBeUndefined();
  });
});

describe('DeliverCorrectionsStep and AwaitCorrectionsStep', () => {
  async function run(t: ReturnType<typeof setup>) {
    await t.start.handle(t.context, () => Promise.resolve());
    await t.deliver.handle(t.context, () =>
      t.wait.handle(t.context, () => {
        t.events.push('next');
        return Promise.resolve();
      }),
    );
  }

  it('sends the cards before the next step and saves every mistake with cardShown', async () => {
    const t = setup(() => Promise.resolve([TENSE, ARTICLE]));
    await run(t);
    expect(t.events).toEqual(['corrections', 'next']);
    expect(t.emit.cards[0]).toMatchObject({ messageId: LEARNER_ID, hiddenCount: 0 });
    expect(t.emit.cards[0]?.cards).toHaveLength(1);
    expect(t.emit.cards[0]?.cards[0]).toMatchObject({
      said: SAID,
      wrong: 'I go',
      category: 'tense',
      dismissed: false,
    });
    const rows = [...t.store.mistakes];
    expect(rows.map((r) => [r.position, r.category, r.cardShown, r.mode])).toEqual([
      [0, 'tense', true, 'balanced'],
      [1, 'article', false, 'balanced'],
    ]);
  });

  it('sends at most two doubts in Accuracy First, also without a card, and saves none', async () => {
    const t = setup(() => Promise.resolve([]), ['a', 'b', 'c'], new AccuracyFirstPolicy());
    await run(t);
    expect(t.emit.cards).toEqual([
      { messageId: LEARNER_ID, cards: [], hiddenCount: 0, doubts: ['a', 'b'] },
    ]);
    expect(t.store.mistakes).toHaveLength(0);
    const balanced = setup(() => Promise.resolve([]), ['a']);
    await run(balanced);
    expect(balanced.events).toEqual(['next']);
  });

  it('sends nothing for a message without mistakes', async () => {
    const t = setup(() => Promise.resolve([]));
    await run(t);
    expect(t.events).toEqual(['next']);
    expect(t.store.mistakes).toHaveLength(0);
  });

  it('keeps small first mistakes without a card: saved, not shown, no event', async () => {
    const t = setup(() => Promise.resolve([ARTICLE]));
    await run(t);
    expect(t.events).toEqual(['next']);
    expect([...t.store.mistakes].map((r) => r.cardShown)).toEqual([false]);
  });

  it('a failed or late analysis drops the cards and the turn goes on', async () => {
    const t = setup(() => Promise.reject(new AnalysisFailed('timeout')));
    await run(t);
    expect(t.events).toEqual(['next']);
    expect(t.store.mistakes).toHaveLength(0);
  });

  it('sends the cards while the reply is still being written (SC-003)', async () => {
    const t = setup(() => Promise.resolve([TENSE]));
    await t.start.handle(t.context, () => Promise.resolve());
    await t.deliver.handle(t.context, async () => {
      await new Promise(setImmediate); // the model is writing
      t.events.push('reply written');
    });
    expect(t.events).toEqual(['corrections', 'reply written']);
  });

  it('a stopped turn waits for nothing, and its mistakes are saved all the same (T066)', async () => {
    let finish: (m: AnalysedMistake[]) => void = () => undefined;
    const t = setup(() => new Promise((resolve) => (finish = resolve)));
    const turn = run(t);
    await new Promise(setImmediate);
    expect(t.events).toEqual([]); // the reply is written, `done` is held for the cards
    t.controller.abort();
    await turn;
    expect(t.events).toEqual(['next']);
    expect(t.store.mistakes).toHaveLength(0);
    finish([TENSE]);
    await t.context.delivery;
    expect(t.store.mistakes).toEqual([
      expect.objectContaining({ category: 'tense', cardShown: true }),
    ]);
  });

  it('a reply that failed before its first word keeps the mistakes too (T066)', async () => {
    const t = setup(() => Promise.resolve([TENSE]));
    await t.start.handle(t.context, () => Promise.resolve());
    const failed = t.deliver.handle(t.context, () => Promise.reject(new Error('model down')));
    await expect(failed).rejects.toThrow('model down');
    await t.context.delivery;
    expect(t.store.mistakes).toHaveLength(1);
  });

  it('a failure while saving is logged without text and does not stop the turn', async () => {
    const t = setup(() => Promise.resolve([TENSE]));
    jest.spyOn(t.mistakes, 'saveAll').mockRejectedValue(new Error(`db down for ${SAID}`));
    await run(t);
    expect(t.events).toEqual(['next']);
    expect(logged.join('\n')).not.toContain('supermarket');
  });

  it('counts earlier mistakes of the session: the same kind again shows its card', async () => {
    const t = setup(() => Promise.resolve([ARTICLE]));
    const earlierId = '1a1b1c1d-1e1f-4a1b-8c1d-1e1f1a1b1c1d';
    t.store.messages.push({ id: earlierId, sessionId: SESSION_ID, seq: 1 } as MessageRecord);
    await t.mistakes.saveAll([
      {
        sessionId: SESSION_ID,
        messageId: earlierId,
        position: 0,
        kind: 'grammar',
        category: 'article',
        changesMeaning: false,
        wrong: 'a egg',
        corrected: 'x',
        natural: 'x',
        explanationVi: 'x',
        mode: 'balanced',
        cardShown: false,
      },
    ]);
    await run(t);
    expect(t.emit.cards[0]?.cards.map((c) => c.category)).toEqual(['article']);
  });
});

describe('the earlier mistake on a card (feature 016, US3)', () => {
  /** A mistake of `rule` saved in another session of the same learner. */
  async function withEarlier(t: ReturnType<typeof setup>, rule = TENSE.rule) {
    const messageId = '1a1b1c1d-1e1f-4a1b-8c1d-1e1f1a1b1c1d';
    t.store.sessions.set(EARLIER_SESSION, { id: EARLIER_SESSION, userId: 'u1' } as SessionRecord);
    t.store.messages.push({
      id: messageId,
      sessionId: EARLIER_SESSION,
      seq: 2,
      content: EARLIER_SAID,
    } as MessageRecord);
    const [saved] = await t.mistakes.saveAll([
      {
        ...TENSE,
        rule,
        wrong: 'meet',
        corrected: 'Last week I met my friend.',
        sessionId: EARLIER_SESSION,
        messageId,
        position: 0,
        mode: 'balanced',
        cardShown: true,
      },
    ]);
    return saved as MistakeRecord;
  }
  async function cardOf(t: ReturnType<typeof setup>) {
    await t.start.handle(t.context, () => Promise.resolve());
    await t.deliver.handle(t.context, () => Promise.resolve());
    await t.context.delivery;
    expect(t.emit.cards[0]?.cards).toHaveLength(1);
    return t.emit.cards[0]?.cards[0];
  }

  it('shows the saved sentence word for word and keeps which one it was', async () => {
    const t = setup(() => Promise.resolve([TENSE]));
    const earlier = await withEarlier(t);
    expect((await cardOf(t))?.earlier).toEqual({
      said: EARLIER_SAID,
      corrected: 'Last week I met my friend.',
      at: earlier.createdAt.toISOString(),
    });
    expect([...t.store.mistakes].at(-1)).toMatchObject({
      rule: TENSE.rule,
      similarMistakeId: earlier.id,
    });
  });

  it.each([
    ['the model named no rule', { ...TENSE, rule: null }, TENSE.rule],
    ['the old mistake has no rule (FR-023)', TENSE, null],
    ['it was another rule', TENSE, 'will for a decision made now'],
  ])('shows the same card without the line when %s', async (_name, mistake, oldRule) => {
    const t = setup(() => Promise.resolve([mistake]));
    await withEarlier(t, oldRule);
    expect(await cardOf(t)).not.toHaveProperty('earlier');
  });

  it.each([
    ['fails', () => Promise.reject(new Error(`db down for ${SAID}`))],
    ['is late', () => new Promise<never>(() => undefined)],
  ])('shows the same card without the line when the look-up %s (FR-022)', async (_name, lookup) => {
    const t = setup(() => Promise.resolve([TENSE]));
    await withEarlier(t);
    jest.spyOn(t.mistakes, 'findSameRule').mockImplementation(lookup);
    const started = Date.now();
    expect(await cardOf(t)).not.toHaveProperty('earlier');
    expect(Date.now() - started).toBeLessThan(300);
    expect(logged.join('\n')).not.toContain('supermarket');
  });
});

describe('reply and cards in one stream (feature 012, SC-003)', () => {
  it('the speaking emitter does not hold the cards for the audio', async () => {
    const events: string[] = [];
    const inner = emitter(events);
    const speaker = new SpeakingEmitter(inner, {
      synthesize: () =>
        Promise.resolve({ audio: Buffer.from('a'), mime: 'audio/ogg', durationMs: 100 }),
      concurrency: 1,
      signal: new AbortController().signal,
    });
    speaker.delta('Hello there. ');
    speaker.corrections({
      messageId: LEARNER_ID,
      cards: [
        {
          id: '2b2c2d2e-2f2a-4b2c-8d2e-2f2a2b2c2d2e',
          messageId: LEARNER_ID,
          kind: 'grammar',
          category: 'tense',
          said: SAID,
          wrong: 'I go',
          corrected: 'x',
          natural: 'x',
          explanationVi: 'x',
          dismissed: false,
        },
      ],
      hiddenCount: 0,
      doubts: [],
    });
    speaker.done({ id: LEARNER_ID } as never, 1);
    await speaker.finish();
    expect(events).toEqual(['delta:Hello there. ', 'corrections', 'audio:0', 'done']);
  });
});
