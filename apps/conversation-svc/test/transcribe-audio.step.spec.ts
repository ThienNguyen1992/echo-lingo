import type { LearnerProfileClient } from '../src/learners/learner-profile.client';
import { FakeSpeechClient } from '../src/speech/fake-speech.client';
import { TranscribeAudioStep } from '../src/turns/steps/transcribe-audio.step';
import { newTurnContext } from '../src/turns/turn-step';
import type { TurnContext } from '../src/turns/turn-step';

// T025 (feature 004, US1): the first link of a spoken turn.

const PROFILE = {
  cefrLevel: 'B1',
  preferredVoice: 'af_heart',
  speechRate: 'normal',
  saveRecordings: false,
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
      done: jest.fn(),
    },
  });
}

describe('TranscribeAudioStep', () => {
  const learners = { profile: jest.fn() };
  const step = (speech = new FakeSpeechClient()) =>
    new TranscribeAudioStep(speech, learners as unknown as LearnerProfileClient);

  beforeEach(() => learners.profile.mockReset().mockResolvedValue(PROFILE));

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

  it('stops before the stream when no speech was found', async () => {
    const ctx = context('silence');
    const next = jest.fn();
    await expect(step().handle(ctx, next)).rejects.toMatchObject({ code: 'AUDIO_INVALID' });
    expect(ctx.emit.transcript).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it('refuses a context without a recording', async () => {
    const ctx = context('say:hi');
    delete ctx.audio;
    await expect(step().handle(ctx, () => Promise.resolve())).rejects.toThrow(/recording/);
  });
});
