import type { LearnerProfileClient } from '../src/learners/learner-profile.client';
import { FakeSpeechClient } from '../src/speech/fake-speech.client';
import { RepeatCounter } from '../src/speech/repeat-counter';
import { MOVE_CLOSER_PHRASE, REPEAT_PHRASES } from '../src/speech/repeat-phrases';
import { TranscribeAudioStep } from '../src/turns/steps/transcribe-audio.step';
import { newTurnContext } from '../src/turns/turn-step';
import type { TurnContext } from '../src/turns/turn-step';

import { FakePronunciationClient } from './support/pronunciation';

// T025 (feature 004, US1): the first link of a spoken turn.

const PROFILE = {
  cefrLevel: 'B1',
  preferredVoice: 'af_heart',
  speechRate: 'normal',
  saveRecordings: false,
  correctionMode: 'balanced',
  memoryEnabled: false,
  goals: [],
} as const;

function context(recording: string): TurnContext {
  return newTurnContext({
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
    audio: { data: Buffer.from(recording), mime: 'audio/webm' },
    signal: new AbortController().signal,
    emit: {
      transcript: jest.fn(),
      accepted: jest.fn(),
      delta: jest.fn(),
      sentence: jest.fn(),
      audio: jest.fn(),
      repeat: jest.fn(),
      vocab: jest.fn(),
      corrections: jest.fn(),
      videos: jest.fn(),
      images: jest.fn(),
      mc: jest.fn(),
      ended: jest.fn(),
      done: jest.fn(),
    },
  });
}

describe('TranscribeAudioStep', () => {
  const learners = { profile: jest.fn() };
  const repeats = new RepeatCounter();
  const pronunciation = new FakePronunciationClient();
  const step = (speech = new FakeSpeechClient()) =>
    new TranscribeAudioStep(
      speech,
      learners as unknown as LearnerProfileClient,
      repeats,
      pronunciation,
      { STT_MIN_CONFIDENCE: 0.35 },
    );

  beforeEach(() => {
    learners.profile.mockReset().mockResolvedValue(PROFILE);
    repeats.reset('s');
    repeats.reset('another-session');
  });

  it('sets input, duration, words and profile, emits the transcript, then hands on', async () => {
    const ctx = context('say:I like football');
    const next = jest.fn().mockResolvedValue(undefined);
    await step().handle(ctx, next);

    expect(ctx.input).toBe('I like football');
    expect(ctx.speechDurationMs).toBe(1200);
    expect(ctx.words?.map((w) => w.word)).toEqual(['I', 'like', 'football']);
    expect(ctx.profile).toEqual(PROFILE);
    expect(ctx.emit.transcript).toHaveBeenCalledWith('I like football', 1200);
    expect(ctx.timer.has('sttMs')).toBe(true);
    expect(learners.profile).toHaveBeenCalledWith('user-1');
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('takes off the endings recognition added, for the page and for the correction', async () => {
    pronunciation.said.set('Last week I watched it', 'Last week I watch it');
    const ctx = context('say:Last week I watched it');
    await step().handle(ctx, jest.fn());
    expect(ctx.input).toBe('Last week I watch it');
    expect(ctx.emit.transcript).toHaveBeenCalledWith('Last week I watch it', 2000);
  });

  it('asks only about a short turn with a word that has such an ending', async () => {
    pronunciation.texts.length = 0;
    for (const said of ['I go to school', 'I watched it. '.repeat(15)])
      await step().handle(context(`say:${said}`), jest.fn());
    expect(pronunciation.texts).toEqual([]);
  });

  it('reads the profile while recognition runs, not after it', async () => {
    const order: string[] = [];
    const speech = new FakeSpeechClient();
    const transcribe = speech.transcribe.bind(speech);
    speech.transcribe = async (audio) => {
      order.push('stt start');
      await new Promise((resolve) => setTimeout(resolve, 20));
      order.push('stt end');
      return transcribe(audio);
    };
    learners.profile.mockImplementation(() => {
      order.push('profile');
      return Promise.resolve(PROFILE);
    });
    await step(speech).handle(context('say:hello there'), () => Promise.resolve());
    expect(order).toEqual(['stt start', 'profile', 'stt end']);
  });

  it('trims the recognised text', async () => {
    const ctx = context('say:   spaced out   ');
    await step().handle(ctx, () => Promise.resolve());
    expect(ctx.input).toBe('spaced out');
  });

  it.each([
    ['fail', 'STT_UNAVAILABLE'],
    ['invalid', 'AUDIO_INVALID'],
    ['toolarge', 'AUDIO_TOO_LARGE'],
  ])('lets %s through as %s without emitting or continuing', async (recording, code) => {
    const ctx = context(recording);
    const next = jest.fn();
    await expect(step().handle(ctx, next)).rejects.toMatchObject({ code });
    expect(ctx.emit.transcript).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  describe('not understood (US3)', () => {
    it('asks to repeat, with its speech, and stops: nothing for the next steps', async () => {
      const ctx = context('silence');
      ctx.profile = undefined;
      const next = jest.fn();
      const speech = new FakeSpeechClient();
      await step(speech).handle(ctx, next);
      expect(next).not.toHaveBeenCalled();
      expect(ctx.emit.transcript).not.toHaveBeenCalled();
      expect(ctx.input).toBe('');
      const [notice] = (ctx.emit.repeat as jest.Mock).mock.calls[0] as [
        { text: string; audioBase64: string | null; attempts: number },
      ];
      expect(REPEAT_PHRASES).toContain(notice.text);
      expect(notice.attempts).toBe(1);
      expect(notice.audioBase64).toBe(Buffer.from(`audio:${notice.text}`).toString('base64'));
      expect(speech.synthesized).toEqual([
        { text: notice.text, voice: 'af_heart', speed: 'normal' },
      ]);
    });

    it('does the same when the words are very uncertain', async () => {
      const ctx = context('unclear:mumble mumble');
      const next = jest.fn();
      await step().handle(ctx, next);
      expect(next).not.toHaveBeenCalled();
      expect(ctx.emit.repeat).toHaveBeenCalledTimes(1);
      expect(ctx.emit.transcript).not.toHaveBeenCalled();
    });

    it('sends no audio when the voice is off, or when speech fails', async () => {
      const quiet = context('silence');
      quiet.voice = false;
      const speech = new FakeSpeechClient();
      await step(speech).handle(quiet, jest.fn());
      expect(speech.synthesized).toEqual([]);
      expect(quiet.emit.repeat).toHaveBeenCalledWith(
        expect.objectContaining({ audioBase64: null }),
      );

      const broken = new FakeSpeechClient();
      broken.failSynthesis = true;
      const ctx = context('silence');
      await step(broken).handle(ctx, jest.fn());
      expect(ctx.emit.repeat).toHaveBeenCalledWith(expect.objectContaining({ audioBase64: null }));
    });

    it('counts misses in a row and resets after an understood recording', async () => {
      const attempts = async (recording: string) => {
        const ctx = context(recording);
        await step().handle(ctx, () => Promise.resolve());
        return (ctx.emit.repeat as jest.Mock).mock.calls[0]?.[0] as
          { text: string; attempts: number } | undefined;
      };
      const first = await attempts('silence');
      const second = await attempts('silence');
      const third = await attempts('silence');
      expect([first?.attempts, second?.attempts, third?.attempts]).toEqual([1, 2, 3]);
      expect(third?.text).toBe(MOVE_CLOSER_PHRASE);
      expect(second?.text).not.toBe(first?.text);

      expect(await attempts('say:now it works')).toBeUndefined();
      expect((await attempts('silence'))?.attempts).toBe(1);
    });

    it('keeps the counts of different sessions apart', async () => {
      const other = context('silence');
      other.session = { ...other.session, id: 'another-session' };
      await step().handle(other, () => Promise.resolve());
      expect((other.emit.repeat as jest.Mock).mock.calls[0]?.[0]).toMatchObject({ attempts: 1 });
    });
  });

  it('refuses a context without a recording', async () => {
    const ctx = context('say:hi');
    delete ctx.audio;
    await expect(step().handle(ctx, () => Promise.resolve())).rejects.toThrow(/recording/);
  });
});
