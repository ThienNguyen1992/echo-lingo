import type { TopicSnapshot } from '@echo-lingo/contracts';

import type { MessageRecord, SessionRecord } from '../src/persistence/records';
import { TrackTargetWordsStep } from '../src/turns/steps/track-target-words.step';
import { newTurnContext } from '../src/turns/turn-step';
import type { TurnContext } from '../src/turns/turn-step';
import { TargetWordMatcher } from '../src/vocabulary/target-word-matcher';

import { InMemoryStore, InMemoryWordUseRepository } from './support/in-memory-repositories';

// T036 (feature 005, US2, FR-012): TrackTargetWordsStep in the turn pipeline.

const SNAPSHOT: TopicSnapshot = {
  title: 'Checking in at a hotel',
  summaryVi: 'Nhận phòng khách sạn.',
  category: 'situations',
  level: 'B1',
  kind: 'library',
  scenario: {
    partnerRole: 'a receptionist',
    learnerRole: 'a hotel guest',
    setting: 'A hotel lobby in the evening.',
    goals: ['Confirm the reservation', 'Ask for the wifi'],
  },
  targetWords: [
    { text: 'reservation', forms: [] },
    { text: 'check in', forms: [] },
    { text: 'passport', forms: [] },
    { text: 'wifi', forms: [] },
    { text: 'go', forms: ['went', 'gone'] },
    { text: 'breakfast', forms: [] },
  ],
};

function makeSession(topicSnapshot: TopicSnapshot | null = SNAPSHOT): SessionRecord {
  return {
    id: 'session-1',
    userId: 'user-1',
    mode: topicSnapshot ? 'topic' : 'free',
    status: 'open',
    cefrLevel: 'B1',
    promptVersion: topicSnapshot ? 'topic@3' : 'free@1',
    startedAt: new Date('2026-12-12T08:00:00.000Z'),
    endedAt: null,
    durationSec: null,
    turnCount: 0,
    topicId: topicSnapshot ? 'topic-1' : null,
    topicSnapshot,
    imageTheme: null,
    plan: null,
    weaknessFocus: null,
  };
}

function makeLearnerMessage(content: string, id = 'msg-1'): MessageRecord {
  return {
    id,
    sessionId: 'session-1',
    seq: 2,
    author: 'learner',
    content,
    state: 'complete',
    errorCode: null,
    createdAt: new Date('2026-12-12T08:00:05.000Z'),
    audioKey: null,
    audioDurationMs: null,
    words: null,
    videoOfferTopic: null,
    imageStep: null,
  };
}

function makeContext(
  session: SessionRecord,
  learnerMessage?: MessageRecord,
): { ctx: TurnContext; vocabEvents: string[][] } {
  const vocabEvents: string[][] = [];
  const ctx = newTurnContext({
    session,
    body: { text: learnerMessage?.content ?? '' },
    signal: new AbortController().signal,
    emit: {
      transcript: jest.fn(),
      accepted: jest.fn(),
      delta: jest.fn(),
      sentence: jest.fn(),
      audio: jest.fn(),
      repeat: jest.fn(),
      vocab: (words) => vocabEvents.push(words),
      corrections: jest.fn(),
      videos: jest.fn(),
      images: jest.fn(),
      mc: jest.fn(),
      ended: jest.fn(),
      done: jest.fn(),
    },
  });
  ctx.learnerMessage = learnerMessage;
  ctx.input = learnerMessage?.content ?? '';
  return { ctx, vocabEvents };
}

describe('TrackTargetWordsStep', () => {
  const matcher = new TargetWordMatcher();

  it('tracks first-use words, emits vocab, and sets context.unusedWords', async () => {
    const store = new InMemoryStore();
    const repo = new InMemoryWordUseRepository(store);
    const step = new TrackTargetWordsStep(matcher, repo);
    const next = jest.fn().mockResolvedValue(undefined);

    const { ctx, vocabEvents } = makeContext(
      makeSession(),
      makeLearnerMessage('Hi, I checked in and have my reservation here.'),
    );
    await step.handle(ctx, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(vocabEvents).toEqual([['reservation', 'check in']]);
    expect(ctx.unusedWords).toEqual(['passport', 'wifi', 'go', 'breakfast']);
    expect(store.wordUses.map((u) => [u.word, u.messageId])).toEqual([
      ['reservation', 'msg-1'],
      ['check in', 'msg-1'],
    ]);
  });

  it('emits vocab only for newly used words on later turns and updates unusedWords', async () => {
    const store = new InMemoryStore();
    const repo = new InMemoryWordUseRepository(store);
    const step = new TrackTargetWordsStep(matcher, repo);

    const first = makeContext(makeSession(), makeLearnerMessage('My reservation is ready.', 'm1'));
    await step.handle(first.ctx, jest.fn().mockResolvedValue(undefined));

    const second = makeContext(
      makeSession(),
      makeLearnerMessage('Same reservation, and here is my passport.', 'm2'),
    );
    await step.handle(second.ctx, jest.fn().mockResolvedValue(undefined));

    expect(second.vocabEvents).toEqual([['passport']]);
    expect(second.ctx.unusedWords).toEqual(['check in', 'wifi', 'go', 'breakfast']);

    // A quiet turn with no new target words emits no vocab event, still sets unusedWords.
    const third = makeContext(makeSession(), makeLearnerMessage('Thank you!', 'm3'));
    await step.handle(third.ctx, jest.fn().mockResolvedValue(undefined));
    expect(third.vocabEvents).toEqual([]);
    expect(third.ctx.unusedWords).toEqual(['check in', 'wifi', 'go', 'breakfast']);
  });

  it('does nothing for free talk sessions', async () => {
    const store = new InMemoryStore();
    const repo = new InMemoryWordUseRepository(store);
    const insertSpy = jest.spyOn(repo, 'insertNew');
    const step = new TrackTargetWordsStep(matcher, repo);
    const next = jest.fn().mockResolvedValue(undefined);

    const { ctx, vocabEvents } = makeContext(
      makeSession(null),
      makeLearnerMessage('I have a reservation and a passport.'),
    );
    await step.handle(ctx, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(insertSpy).not.toHaveBeenCalled();
    expect(vocabEvents).toEqual([]);
    expect(ctx.unusedWords).toBeUndefined();
  });

  it('ticks nothing when no learner message was stored (not-understood audio turn, FR-012)', async () => {
    const store = new InMemoryStore();
    const repo = new InMemoryWordUseRepository(store);
    const insertSpy = jest.spyOn(repo, 'insertNew');
    const step = new TrackTargetWordsStep(matcher, repo);
    const next = jest.fn().mockResolvedValue(undefined);

    const { ctx, vocabEvents } = makeContext(makeSession(), undefined);
    ctx.input = 'reservation passport';
    await step.handle(ctx, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(insertSpy).not.toHaveBeenCalled();
    expect(vocabEvents).toEqual([]);
    expect(store.wordUses).toEqual([]);
  });

  it('logs repository failures by error kind only (no learner text) and lets the turn continue', async () => {
    const store = new InMemoryStore();
    const repo = new InMemoryWordUseRepository(store);
    jest
      .spyOn(repo, 'insertNew')
      .mockRejectedValue(new Error('secret learner text reservation must not appear'));
    const step = new TrackTargetWordsStep(matcher, repo);
    const loggerWarn = jest.spyOn(
      (step as unknown as { logger: { warn: jest.Mock } }).logger,
      'warn',
    );
    const next = jest.fn().mockResolvedValue(undefined);

    const { ctx, vocabEvents } = makeContext(
      makeSession(),
      makeLearnerMessage('Secret reservation message'),
    );
    await expect(step.handle(ctx, next)).resolves.toBeUndefined();

    expect(next).toHaveBeenCalledTimes(1);
    expect(vocabEvents).toEqual([]);
    // No nudge instead of an undefined list (which would list every word as unused).
    expect(ctx.unusedWords).toEqual([]);
    expect(loggerWarn).toHaveBeenCalledTimes(1);
    const [logged] = loggerWarn.mock.calls[0] as [string];
    expect(logged).toContain('session-1');
    expect(logged).toContain('Error');
    expect(logged).not.toContain('Secret');
    expect(logged).not.toContain('reservation');
  });
});
