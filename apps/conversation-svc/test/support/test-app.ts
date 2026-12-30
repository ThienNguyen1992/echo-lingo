import type { CefrLevel, CorrectionMode, SpeechRate, VoiceId } from '@echo-lingo/contracts';
import { OutboxPublisher } from '@echo-lingo/nest-common/messaging';
import { AmqpConnectionManager } from '@golevelup/nestjs-rabbitmq';
import type { INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import pino from 'pino';

import { FakeImageFinder } from '../../src/images/fake-image.finder';
import { ImageFinder } from '../../src/images/image-finder';
import { LearnerProfileClient } from '../../src/learners/learner-profile.client';
import type { LearnerProfile } from '../../src/learners/learner-profile.client';
import { Clock } from '../../src/mc/clock';
import { FakeTextEmbedder } from '../../src/memory/fake-text-embedder';
import { TextEmbedder } from '../../src/memory/text-embedder';
import { PronunciationClient } from '../../src/pronunciation/pronunciation.client';
import { MemoryRecordingStorage } from '../../src/recordings/memory-recording.storage';
import { RecordingStorage } from '../../src/recordings/recording-storage';
import { FakeSpeechClient } from '../../src/speech/fake-speech.client';
import { SpeechClient } from '../../src/speech/speech-client';
import { FakeVideoFinder } from '../../src/videos/fake-video.finder';
import { VideoFinder } from '../../src/videos/video-finder';
import { FakeReviewWordsClient } from '../../src/weaknesses/fake-review-words.client';
import { FakeWeaknessHistoryRepository } from '../../src/weaknesses/fake-weakness-history.repository';
import { ReviewWordsClient } from '../../src/weaknesses/review-words.client';
import { WeaknessHistoryRepository } from '../../src/weaknesses/weakness-history.repository';

import { FakeClock } from './fake-clock';
import type { InMemoryStore } from './in-memory-repositories';
import { inMemoryRepositories } from './in-memory-repositories';
import { FakePronunciationClient } from './pronunciation';
import { TEST_ENV } from './test-env';

/** LearnerProfileClient without user-svc: every learner has `level` (change it per test). */
export class FakeLearnerProfileClient {
  currentLevel: CefrLevel = 'B1';
  goals: LearnerProfile['goals'] = ['everyday_conversation'];
  /** Voice, speed and recording consent of every learner (change them per test). */
  preferredVoice: VoiceId = 'af_heart';
  speechRate: SpeechRate = 'normal';
  saveRecordings = false;
  correctionMode: CorrectionMode = 'balanced';
  memoryEnabled = false;

  level(): Promise<CefrLevel> {
    return Promise.resolve(this.currentLevel);
  }

  profile(): Promise<LearnerProfile> {
    return Promise.resolve({
      cefrLevel: this.currentLevel,
      preferredVoice: this.preferredVoice,
      speechRate: this.speechRate,
      saveRecordings: this.saveRecordings,
      correctionMode: this.correctionMode,
      memoryEnabled: this.memoryEnabled,
      goals: this.goals,
    });
  }
}

/** OutboxPublisher without RabbitMQ: records what the relay sent; set `failing` to refuse. */
export class RecordingOutboxPublisher extends OutboxPublisher {
  published: unknown[] = [];
  failing = false;

  publish(envelope: unknown): Promise<void> {
    if (this.failing) return Promise.reject(new Error('broker down'));
    this.published.push(envelope);
    return Promise.resolve();
  }
}

export interface TestApp {
  app: INestApplication;
  store: InMemoryStore;
  learners: FakeLearnerProfileClient;
  /** Scripted speech-svc: set `failSynthesis`, read `synthesized`, … */
  speech: FakeSpeechClient;
  /** Scripted pronunciation-svc: `said` holds what was really said. */
  pronunciation: FakePronunciationClient;
  /** In-memory recording storage: read `objects`, set `failing`. */
  recordings: MemoryRecordingStorage;
  /** Scripted media-svc: set `outcome`, read `calls` (feature 006). */
  videos: FakeVideoFinder;
  /** Scripted media-svc photo search (feature 007): set `outcome`, read `calls`, `fetched`, `reported`. */
  images: FakeImageFinder;
  events: RecordingOutboxPublisher;
  /** Seeded history of the Weaknesses list (feature 014): `replace(entries)`. */
  weaknessHistory: FakeWeaknessHistoryRepository;
  /** Review words of every learner (feature 014): set `available`, read `reads`. */
  reviewWords: FakeReviewWordsClient;
  /** The clock the stage rules read (feature 009): `advance(seconds)` moves the session along. */
  clock: FakeClock;
  /** Text vectors (feature 016): set `failing`. */
  embedder: FakeTextEmbedder;
  /** Every JSON log line written by the app. */
  logLines: string[];
  close(): Promise<void>;
}

/** What the weakness feature reads from outside (feature 014): its history and user-svc's words. */
function weaknessFakes() {
  const history = new FakeWeaknessHistoryRepository();
  const words = new FakeReviewWordsClient();
  return {
    history,
    words,
    providers: [
      [WeaknessHistoryRepository, history],
      [ReviewWordsClient, words],
    ] as const,
  };
}

/**
 * The real conversation-svc HTTP stack with in-memory repositories, a fake learner profile and
 * the fake model (LLM_PROVIDER=fake), so it runs without PostgreSQL, user-svc or a key. Call once
 * per test file, in `beforeAll`; `env` overrides TEST_ENV.
 */
export async function createTestApp(env: Record<string, string> = {}): Promise<TestApp> {
  const savedEnv = { ...process.env };
  Object.assign(process.env, TEST_ENV, env);
  const logLines: string[] = [];
  // The logger writes to pino.destination(1); capture it instead. AppModule is loaded after the
  // spy because the logger module is created when AppModule is evaluated.
  const spy = jest
    .spyOn(pino, 'destination')
    .mockReturnValue({ write: (line: string) => logLines.push(line) } as never);
  const { AppModule } = jest.requireActual<{ AppModule: Type<unknown> }>('../../src/app.module');

  const fakes = inMemoryRepositories();
  const learners = new FakeLearnerProfileClient();
  const speech = new FakeSpeechClient();
  const pronunciation = new FakePronunciationClient();
  const recordings = new MemoryRecordingStorage();
  const events = new RecordingOutboxPublisher();
  const videos = new FakeVideoFinder();
  const images = new FakeImageFinder();
  const clock = new FakeClock();
  const embedder = new FakeTextEmbedder();
  const weakness = weaknessFakes();
  let builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(LearnerProfileClient)
    .useValue(learners)
    .overrideProvider(SpeechClient)
    .useValue(speech)
    .overrideProvider(PronunciationClient)
    .useValue(pronunciation)
    .overrideProvider(RecordingStorage)
    .useValue(recordings)
    .overrideProvider(VideoFinder)
    .useValue(videos)
    .overrideProvider(ImageFinder)
    .useValue(images)
    .overrideProvider(OutboxPublisher)
    .useValue(events)
    .overrideProvider(Clock)
    .useValue(clock)
    .overrideProvider(TextEmbedder)
    .useValue(embedder)
    // No RabbitMQ: an empty connection manager, so nothing connects and shutdown is instant.
    .overrideProvider(AmqpConnectionManager)
    .useValue(new AmqpConnectionManager());
  for (const [token, fake] of [...fakes.providers, ...weakness.providers]) {
    builder = builder.overrideProvider(token).useValue(fake);
  }
  const app = (await builder.compile()).createNestApplication();
  await app.init();

  return {
    app,
    store: fakes.store,
    learners,
    speech,
    pronunciation,
    recordings,
    videos,
    images,
    events,
    weaknessHistory: weakness.history,
    reviewWords: weakness.words,
    clock,
    embedder,
    logLines,
    async close() {
      await app.close();
      spy.mockRestore();
      process.env = savedEnv;
    },
  };
}
