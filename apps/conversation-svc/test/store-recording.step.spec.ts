import { Logger } from '@nestjs/common';

import type { LearnerProfile } from '../src/learners/learner-profile.client';
import type { MessageRepository } from '../src/persistence/message.repository';
import type { MessageRecord, SessionRecord } from '../src/persistence/records';
import { MemoryRecordingStorage } from '../src/recordings/memory-recording.storage';
import { recordingKey } from '../src/recordings/recording-storage';
import { StoreRecordingStep } from '../src/turns/steps/store-recording.step';
import { newTurnContext } from '../src/turns/turn-step';
import type { TurnContext, TurnEmitter } from '../src/turns/turn-step';

// T083 (feature 004, US7): the learner's recording is kept only when the profile allows it, in
// the background, and a failed upload never reaches the learner.

const USER = '7a1b2c3d-4e5f-4a6b-9c7d-8e9f0a1b2c3d';
const SESSION = 'a1000000-0000-4000-8000-000000000001';
const MESSAGE = 'b2000000-0000-4000-8000-000000000002';
const profile = (saveRecordings: boolean): LearnerProfile => ({
  cefrLevel: 'B1',
  preferredVoice: 'af_heart',
  speechRate: 'normal',
  saveRecordings,
  correctionMode: 'balanced',
  memoryEnabled: false,
  goals: [],
});

function setup() {
  const storage = new MemoryRecordingStorage();
  const keys = new Map<string, string | null>();
  const messages = {
    setAudioKey: jest.fn((id: string, key: string | null) => {
      keys.set(id, key);
      return Promise.resolve();
    }),
  };
  const step = new StoreRecordingStep(storage, messages as unknown as MessageRepository);
  const context = (options: { save: boolean; spoken?: boolean }): TurnContext => ({
    ...newTurnContext({
      session: { id: SESSION, userId: USER, turnCount: 0 } as SessionRecord,
      body: {},
      signal: new AbortController().signal,
      emit: {} as TurnEmitter,
      ...(options.spoken === false
        ? {}
        : { audio: { data: Buffer.from('voice'), mime: 'audio/webm' } }),
    }),
    profile: profile(options.save),
    learnerMessage: { id: MESSAGE } as MessageRecord,
  });
  return { storage, keys, messages, step, context };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('StoreRecordingStep', () => {
  let warn: jest.SpyInstance;
  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => warn.mockRestore());

  it('keeps the recording under <userId>/<sessionId>/<messageId> and sets the message key', async () => {
    const { step, storage, keys, context } = setup();
    const next = jest.fn(() => Promise.resolve());
    await step.handle(context({ save: true }), next);
    await settle();
    const key = recordingKey(USER, SESSION, MESSAGE);
    expect(key).toBe(`${USER}/${SESSION}/${MESSAGE}`);
    expect(storage.objects.get(key)).toMatchObject({ mime: 'audio/webm' });
    expect(storage.objects.get(key)?.data.toString()).toBe('voice');
    expect(keys.get(MESSAGE)).toBe(key);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('uploads nothing when recording storage is off', async () => {
    const { step, storage, messages, context } = setup();
    await step.handle(context({ save: false }), () => Promise.resolve());
    await settle();
    expect(storage.objects.size).toBe(0);
    expect(messages.setAudioKey).not.toHaveBeenCalled();
  });

  it('does nothing for a typed message (no recording)', async () => {
    const { step, storage, context } = setup();
    await step.handle(context({ save: true, spoken: false }), () => Promise.resolve());
    await settle();
    expect(storage.objects.size).toBe(0);
  });

  it('does not make the turn wait for the upload', async () => {
    const { step, storage, context } = setup();
    let release: () => void = () => undefined;
    storage.put = () => new Promise<void>((resolve) => (release = resolve));
    const next = jest.fn(() => Promise.resolve());
    await step.handle(context({ save: true }), next);
    expect(next).toHaveBeenCalledTimes(1); // the chain went on while the upload is still running
    release();
  });

  it('ignores a failed upload, sets no key and logs only the kind of failure, never audio or key', async () => {
    const { step, storage, messages, context } = setup();
    storage.failing = true;
    const next = jest.fn(() => Promise.resolve());
    await expect(step.handle(context({ save: true }), next)).resolves.toBeUndefined();
    await settle();
    expect(next).toHaveBeenCalledTimes(1);
    expect(messages.setAudioKey).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    const logged = String(warn.mock.calls[0]?.[0]);
    expect(logged).not.toContain(USER);
    expect(logged).not.toContain(MESSAGE);
    expect(logged).not.toContain('voice');
  });
});

describe('MemoryRecordingStorage', () => {
  it('puts, gets and deletes by prefix, leaving other prefixes alone', async () => {
    const storage = new MemoryRecordingStorage();
    await storage.put('u1/s1/m1', Buffer.from('a'), 'audio/webm');
    await storage.put('u1/s2/m2', Buffer.from('b'), 'audio/ogg');
    await storage.put('u2/s3/m3', Buffer.from('c'), 'audio/webm');
    expect((await storage.get('u1/s2/m2'))?.mime).toBe('audio/ogg');
    expect(await storage.deleteByPrefix('u1/')).toBe(2);
    expect(await storage.get('u1/s1/m1')).toBeNull();
    expect(await storage.get('u2/s3/m3')).not.toBeNull();
    expect(await storage.deleteByPrefix('u1/')).toBe(0); // idempotent
  });
});
