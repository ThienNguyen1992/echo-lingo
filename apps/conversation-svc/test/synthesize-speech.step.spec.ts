import type { LearnerProfileClient } from '../src/learners/learner-profile.client';
import { FakeSpeechClient } from '../src/speech/fake-speech.client';
import { SynthesizeSpeechStep, speakable } from '../src/turns/steps/synthesize-speech.step';
import { newTurnContext } from '../src/turns/turn-step';
import type { TurnContext } from '../src/turns/turn-step';

// T040 (feature 004, US2): the step that speaks the reply while the model writes it.

const PROFILE = {
  cefrLevel: 'B1',
  preferredVoice: 'am_michael',
  speechRate: 'slow',
  saveRecordings: false,
  correctionMode: 'balanced',
  memoryEnabled: false,
  goals: [],
} as const;

function context(voice = true): {
  ctx: TurnContext;
  events: string[];
  controller: AbortController;
} {
  const events: string[] = [];
  const controller = new AbortController();
  const ctx = newTurnContext({
    session: {
      id: 's',
      userId: 'user-1',
      mode: 'free',
      status: 'open',
      cefrLevel: 'B1',
      promptVersion: 'free@1',
      startedAt: new Date(),
      endedAt: null,
      durationSec: null,
      turnCount: 0,
      topicId: null,
      topicSnapshot: null,
      imageTheme: null,
      plan: null,
      weaknessFocus: null,
    },
    body: undefined,
    voice,
    signal: controller.signal,
    emit: {
      transcript: jest.fn(),
      accepted: jest.fn(),
      delta: (text) => events.push(`delta:${text}`),
      sentence: (index, text) => events.push(`sentence:${index}:${text}`),
      audio: (speech) =>
        events.push(`audio:${speech.index}:${speech.audioBase64 === null ? 'none' : 'ok'}`),
      repeat: jest.fn(),
      vocab: jest.fn(),
      corrections: jest.fn(),
      videos: jest.fn(),
      images: jest.fn(),
      mc: jest.fn(),
      ended: jest.fn(),
      done: () => events.push('done'),
    },
  });
  return { ctx, events, controller };
}

const learners = { profile: jest.fn() };
const build = (speech: FakeSpeechClient) =>
  new SynthesizeSpeechStep(speech, learners as unknown as LearnerProfileClient, {
    TTS_CONCURRENCY: 2,
  });

/** What the generate and persist steps do after this one: stream text pieces, then emit `done`. */
function model(ctx: TurnContext, pieces: string[], between?: () => Promise<void>) {
  return async () => {
    for (const piece of pieces) {
      ctx.emit.delta(piece);
      await between?.();
    }
    ctx.emit.done({} as never, 1);
  };
}

describe('SynthesizeSpeechStep', () => {
  beforeEach(() => learners.profile.mockReset().mockResolvedValue(PROFILE));

  it('sends sentence, then audio, in order, and done after the last audio', async () => {
    const speech = new FakeSpeechClient();
    const { ctx, events } = context();
    await build(speech).handle(
      ctx,
      model(ctx, ['Nice to meet you. ', 'What do you ', 'do for work?']),
    );

    expect(events.filter((e) => !e.startsWith('delta'))).toEqual([
      'sentence:0:Nice to meet you.',
      'sentence:1:What do you do for work?',
      'audio:0:ok',
      'audio:1:ok',
      'done',
    ]);
  });

  it('writes a Vietnamese sentence without announcing speech for it', async () => {
    const speech = new FakeSpeechClient();
    const { ctx, events } = context();
    const pieces = ['"Bí mật" trong tiếng Anh ', 'là "secret". ', 'Can you keep a secret?'];
    await build(speech).handle(ctx, model(ctx, pieces));

    expect(events.filter((e) => e.startsWith('delta'))).toHaveLength(3);
    expect(events.filter((e) => !e.startsWith('delta'))).toEqual([
      'sentence:0:Can you keep a secret?',
      'audio:0:ok',
      'done',
    ]);
  });

  it('speaks the first sentence before the model has finished', async () => {
    const speech = new FakeSpeechClient();
    const { ctx, events } = context();
    let audioBeforeEnd = false;
    const finished = jest.fn();
    await build(speech).handle(ctx, async () => {
      ctx.emit.delta('Nice to meet you. ');
      ctx.emit.delta('What do');
      await new Promise((resolve) => setTimeout(resolve, 20));
      audioBeforeEnd = events.includes('audio:0:ok');
      ctx.emit.delta(' you do?');
      finished();
    });
    expect(audioBeforeEnd).toBe(true);
    expect(events.at(-1)).toBe('audio:1:ok');
  });

  it('uses the learner voice and speed from the profile', async () => {
    const speech = new FakeSpeechClient();
    const { ctx } = context();
    await build(speech).handle(ctx, model(ctx, ['Hello there my friend.']));
    expect(speech.synthesized).toEqual([
      { text: 'Hello there my friend.', voice: 'am_michael', speed: 'slow' },
    ]);
    expect(learners.profile).toHaveBeenCalledTimes(1);
  });

  it('uses a British voice when chosen in the learner profile', async () => {
    const speech = new FakeSpeechClient();
    const { ctx } = context();
    ctx.profile = { ...PROFILE, preferredVoice: 'bf_emma', speechRate: 'normal' };
    await build(speech).handle(ctx, model(ctx, ['Good morning.']));
    expect(speech.synthesized[0]).toMatchObject({ voice: 'bf_emma', speed: 'normal' });
  });

  it('reuses the profile that recognition already read', async () => {
    const speech = new FakeSpeechClient();
    const { ctx } = context();
    ctx.profile = { ...PROFILE, preferredVoice: 'af_heart', speechRate: 'normal' };
    await build(speech).handle(ctx, model(ctx, ['Hello there my friend.']));
    expect(learners.profile).not.toHaveBeenCalled();
    expect(speech.synthesized[0]).toMatchObject({ voice: 'af_heart', speed: 'normal' });
  });

  it('falls back to the default voice when the profile cannot be read', async () => {
    learners.profile.mockRejectedValue(new Error('user-svc down'));
    const speech = new FakeSpeechClient();
    const { ctx, events } = context();
    await build(speech).handle(ctx, model(ctx, ['Hello there my friend.']));
    expect(speech.synthesized[0]).toMatchObject({ voice: 'af_heart', speed: 'normal' });
    expect(events).toContain('audio:0:ok');
  });

  it('makes no speech call and no extra events with voice: false', async () => {
    const speech = new FakeSpeechClient();
    const { ctx, events } = context(false);
    await build(speech).handle(ctx, model(ctx, ['Hello there my friend. How are you?']));
    expect(speech.synthesized).toEqual([]);
    expect(learners.profile).not.toHaveBeenCalled();
    expect(events.filter((e) => !e.startsWith('delta'))).toEqual(['done']);
  });

  it('marks a sentence "no audio" when speech fails and still completes the reply', async () => {
    const speech = new FakeSpeechClient();
    speech.failSynthesis = true;
    const { ctx, events } = context();
    await build(speech).handle(ctx, model(ctx, ['Nice to meet you. How are you today?']));
    expect(events.filter((e) => !e.startsWith('delta'))).toEqual([
      'sentence:0:Nice to meet you.',
      'sentence:1:How are you today?',
      'audio:0:none',
      'audio:1:none',
      'done',
    ]);
  });

  it('delivers audio in order when a later sentence is faster', async () => {
    const speech = new FakeSpeechClient();
    speech.synthesisDelayMs = (text) => (text.startsWith('First') ? 30 : 0);
    const { ctx, events } = context();
    await build(speech).handle(
      ctx,
      model(ctx, ['First sentence is long enough. Second sentence is long too.']),
    );
    expect(events.filter((e) => e.startsWith('audio'))).toEqual(['audio:0:ok', 'audio:1:ok']);
  });

  it('records when the first audio was sent', async () => {
    const speech = new FakeSpeechClient();
    const { ctx } = context();
    await build(speech).handle(ctx, model(ctx, ['Hello there my friend.']));
    expect(ctx.timer.has('firstAudioMs')).toBe(true);
  });

  it('drops the unspoken rest and sends done when the turn is stopped', async () => {
    const speech = new FakeSpeechClient();
    const { ctx, events, controller } = context();
    await build(speech).handle(ctx, async () => {
      ctx.emit.delta('Nice to meet you. ');
      ctx.emit.delta('And the rest of the reply');
      controller.abort();
      ctx.emit.done({} as never, 0);
    });
    expect(events).not.toContain('sentence:1:And the rest of the reply');
    expect(events.at(-1)).toBe('done');
  });

  it('still says what was written when the model fails afterwards', async () => {
    const speech = new FakeSpeechClient();
    const { ctx, events } = context();
    await expect(
      build(speech).handle(ctx, async () => {
        ctx.emit.delta('Nice to meet you. And then');
        ctx.emit.done({} as never, 0);
        throw new Error('model failed');
      }),
    ).rejects.toThrow('model failed');
    expect(events.filter((e) => !e.startsWith('delta'))).toEqual([
      'sentence:0:Nice to meet you.',
      'sentence:1:And then',
      'audio:0:ok',
      'audio:1:ok',
      'done',
    ]);
  });
});

describe('speakable', () => {
  it('removes markdown marks so they are not read aloud', () => {
    expect(speakable('**Great** job, _really_!')).toBe('Great job, really!');
    expect(speakable('  *  ')).toBe('');
  });
});
