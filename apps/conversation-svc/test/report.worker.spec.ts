import { randomUUID } from 'node:crypto';

import { createEnvelope, EVENTS_DLX, EVENTS_EXCHANGE, ROUTING_KEYS } from '@echo-lingo/contracts';
import { OutboxRelay } from '@echo-lingo/nest-common/messaging';
import { Logger } from '@nestjs/common';

import { FakeStructuredLlm } from '../src/llm/fake-structured.llm';
import { LlmError } from '../src/llm/llm-provider';
import { StructuredLlm } from '../src/llm/structured-llm';
import type { StructuredRequest } from '../src/llm/structured-llm';
import { PromptBundle } from '../src/prompts/prompt-bundle';
import { MemoryRecordingStorage } from '../src/recordings/memory-recording.storage';
import { PracticeGenerator } from '../src/reports/practice-generator';
import { REPORT_QUEUE, REPORT_RETRY_QUEUE, ReportWorker } from '../src/reports/report.worker';
import { SessionReportBuilder } from '../src/reports/session-report.builder';
import { SpokenTurnsChecker } from '../src/reports/spoken-turns.checker';
import { TranscriptAnalyzer } from '../src/reports/transcript-analyzer';

import {
  InMemoryMessageRepository,
  InMemoryMistakeRepository,
  InMemoryOutboxRepository,
  InMemorySessionReportRepository,
  InMemorySessionRepository,
  InMemoryStore,
} from './support/in-memory-repositories';
import { FakePronunciationClient, scored } from './support/pronunciation';
import { RecordingOutboxPublisher } from './support/test-app';

const bundle = PromptBundle.load();

class ScriptedStructuredLlm extends StructuredLlm {
  calls = 0;
  constructor(
    private readonly fn: (req: StructuredRequest, signal: AbortSignal) => Promise<unknown>,
  ) {
    super();
  }
  generateObject(request: StructuredRequest, signal: AbortSignal): Promise<unknown> {
    this.calls += 1;
    return this.fn(request, signal);
  }
}

async function seedEndedSession(store: InMemoryStore, turnCount = 3) {
  const userId = randomUUID();
  const sessions = new InMemorySessionRepository(store);
  const messages = new InMemoryMessageRepository(store);
  const session = await sessions.create({
    userId,
    mode: 'free',
    cefrLevel: 'B1',
    promptVersion: 'free@12',
  });
  for (let i = 1; i <= turnCount; i += 1) {
    await messages.append(session.id, {
      author: 'learner',
      content: i === 1 ? 'Yesterday I go to the supermarket.' : `Turn sentence number ${i}.`,
      state: 'complete',
    });
  }
  await sessions.end(session.id, userId, new Date(), () => ({
    eventId: randomUUID(),
    type: ROUTING_KEYS.SESSION_ENDED,
    envelope: {},
  }));
  return { userId, sessionId: session.id };
}

function makeWorker(llm: StructuredLlm, store: InMemoryStore, maxRetries = 2) {
  const publisher = new RecordingOutboxPublisher();
  const relay = new OutboxRelay(new InMemoryOutboxRepository(store), publisher);
  const analyzer = new TranscriptAnalyzer(llm, bundle, { TOPIC_GENERATION_TIMEOUT_MS: 5000 });
  const builder = new SessionReportBuilder(
    analyzer,
    new PracticeGenerator(llm, bundle, { TOPIC_GENERATION_TIMEOUT_MS: 5000 }),
  );
  const reports = new InMemorySessionReportRepository(store);
  const recordings = new MemoryRecordingStorage();
  const scorer = new FakePronunciationClient();
  const messages = new InMemoryMessageRepository(store);
  const mistakes = new InMemoryMistakeRepository(store);
  const worker = new ReportWorker(
    new InMemorySessionRepository(store),
    messages,
    mistakes,
    reports,
    builder,
    new SpokenTurnsChecker(messages, mistakes, recordings, scorer),
    relay,
    { maxRetries, retryDelayMs: 0 },
  );
  return { worker, reports, publisher, relay, recordings, scorer };
}

beforeEach(() => {
  jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe('ReportWorker (FB-02, FB-08, FB-09)', () => {
  it('declares its durable queue on english.events with DLQ routing on rejection', () => {
    const descriptor = Object.getOwnPropertyDescriptor(ReportWorker.prototype, 'onSessionEnded');
    const fn = descriptor?.value as object;
    const keys = Reflect.getMetadataKeys(fn);
    const meta = keys.map((k) => Reflect.getMetadata(k, fn));
    expect(REPORT_QUEUE).toBe('conversation-svc.session.ended');
    expect(JSON.stringify(meta)).toContain(EVENTS_EXCHANGE);
    expect(JSON.stringify(meta)).toContain(ROUTING_KEYS.SESSION_ENDED);
    expect(JSON.stringify(meta)).toContain(EVENTS_DLX);
  });

  it('builds, saves, and publishes session.report_ready through outbox, and skips duplicates', async () => {
    const store = new InMemoryStore();
    const { userId, sessionId } = await seedEndedSession(store, 3);
    store.outbox.length = 0; // ignore initial session.ended outbox entry

    const llm = new FakeStructuredLlm();
    const { worker, reports, publisher, relay } = makeWorker(llm, store);
    const envelope = createEnvelope(ROUTING_KEYS.SESSION_ENDED, {
      userId,
      sessionId,
      mode: 'free',
      durationSec: 45,
      turnCount: 3,
    });

    await worker.onSessionEnded(envelope);
    await relay.kick();

    const saved = await reports.findBySessionId(sessionId);
    expect(saved?.status).toBe('ready');
    expect(saved?.avgPronunciationScore).toBeNull();
    const types = publisher.published.map((e) => (e as { type: string }).type);
    expect(types).toEqual([
      ROUTING_KEYS.SESSION_REPORT_READY,
      ROUTING_KEYS.SESSION_REVIEW_ITEMS_READY,
    ]);
    const itemsEvent = publisher.published[1] as {
      payload: { userId: string; sessionId: string; items: unknown[] };
    };
    expect(itemsEvent.payload).toEqual({
      userId,
      sessionId,
      items: saved?.reviewItems,
    });

    // Redelivered event (same or different eventId for same session) does not rebuild or republish.
    await worker.onSessionEnded({ ...envelope, eventId: randomUUID() });
    await relay.kick();
    // One analysis (duplicates are skipped), then the practice call of the same report.
    expect(llm.requests.map((r) => r.purpose)).toEqual(['report_analysis', 'report_practice']);
    expect(publisher.published).toHaveLength(2);
  });

  it('retries bounded times on transient errors and succeeds when recovery happens', async () => {
    const store = new InMemoryStore();
    const { userId, sessionId } = await seedEndedSession(store, 3);
    let attempt = 0;
    const llm = new ScriptedStructuredLlm(async (req) => {
      attempt += 1;
      if (attempt < 3) throw new LlmError('rate_limited', 'try again', { transient: true });
      return new FakeStructuredLlm().generateObject(req, new AbortController().signal);
    });
    const { worker, reports } = makeWorker(llm, store, 2);

    await worker.onSessionEnded(
      createEnvelope(ROUTING_KEYS.SESSION_ENDED, {
        userId,
        sessionId,
        mode: 'free',
        durationSec: 20,
        turnCount: 3,
      }),
    );

    expect(llm.calls).toBe(4); // 2 failures + the analysis, then the practice call
    expect((await reports.findBySessionId(sessionId))?.status).toBe('ready');
  });

  const ended = (userId: string, sessionId: string) =>
    createEnvelope(ROUTING_KEYS.SESSION_ENDED, {
      userId,
      sessionId,
      mode: 'free',
      durationSec: 20,
      turnCount: 3,
    });
  const requested = (userId: string, sessionId: string) =>
    createEnvelope(ROUTING_KEYS.SESSION_REPORT_REQUESTED, { userId, sessionId });

  it('rejects a permanent error to the DLQ and ends the report as unavailable (FR-018)', async () => {
    const store = new InMemoryStore();
    const { userId, sessionId } = await seedEndedSession(store, 3);
    const llm = new ScriptedStructuredLlm(() =>
      Promise.reject(new LlmError('blocked', 'policy blocked')),
    );
    const { worker, reports } = makeWorker(llm, store, 2);

    await expect(worker.onSessionEnded(ended(userId, sessionId))).rejects.toThrow('blocked');
    expect(llm.calls).toBe(1); // a permanent failure does not retry
    expect(await reports.findBySessionId(sessionId)).toMatchObject({
      status: 'unavailable',
      failureKind: 'blocked',
      retryCount: 0,
    });
  });

  it('rejects an exhausted transient error to the DLQ and ends the report as unavailable', async () => {
    const store = new InMemoryStore();
    const { userId, sessionId } = await seedEndedSession(store, 3);
    const llm = new ScriptedStructuredLlm(() =>
      Promise.reject(new LlmError('unavailable', 'still down', { transient: true })),
    );
    const { worker, reports } = makeWorker(llm, store, 2);

    await expect(worker.onSessionEnded(ended(userId, sessionId))).rejects.toThrow('unavailable');
    expect(llm.calls).toBe(3); // 1 initial + 2 retries, then rejected to DLQ
    expect(await reports.findBySessionId(sessionId)).toMatchObject({
      status: 'unavailable',
      failureKind: 'unavailable',
    });
  });

  it('does not redo an unavailable report when session.ended arrives again', async () => {
    const store = new InMemoryStore();
    const { userId, sessionId } = await seedEndedSession(store, 3);
    const { reports } = makeWorker(new FakeStructuredLlm(), store);
    await reports.markUnavailable(sessionId, 'timeout');
    const llm = new FakeStructuredLlm();
    const { worker } = makeWorker(llm, store);

    await worker.onSessionEnded(ended(userId, sessionId));
    expect(llm.requests).toHaveLength(0);
    expect((await reports.findBySessionId(sessionId))?.status).toBe('unavailable');
  });

  describe('"Try again" (FR-031, research R7)', () => {
    async function unavailableReport(store: InMemoryStore) {
      const seeded = await seedEndedSession(store, 3);
      const reports = new InMemorySessionReportRepository(store);
      await reports.markUnavailable(seeded.sessionId, 'unavailable');
      const retry = await reports.requestRetry(seeded.userId, seeded.sessionId, () => ({
        eventId: randomUUID(),
        type: ROUTING_KEYS.SESSION_REPORT_REQUESTED,
        envelope: {},
      }));
      expect(retry).toEqual({ outcome: 'accepted', retriesLeft: 2 });
      return seeded;
    }

    it('makes the report once and publishes one report_ready, even if the event comes twice', async () => {
      const store = new InMemoryStore();
      const { userId, sessionId } = await unavailableReport(store);
      const llm = new FakeStructuredLlm();
      const { worker, reports, publisher, relay } = makeWorker(llm, store);

      await worker.onReportRequested(requested(userId, sessionId));
      await worker.onReportRequested(requested(userId, sessionId));
      await relay.kick();

      expect(await reports.findBySessionId(sessionId)).toMatchObject({
        status: 'ready',
        retryCount: 1,
        failureKind: null,
      });
      expect(llm.requests.filter((r) => r.purpose === 'report_analysis')).toHaveLength(1);
      const readyEvents = publisher.published.filter(
        (e) => (e as { type?: string }).type === ROUTING_KEYS.SESSION_REPORT_READY,
      );
      const reviewEvents = publisher.published.filter(
        (e) => (e as { type?: string }).type === ROUTING_KEYS.SESSION_REVIEW_ITEMS_READY,
      );
      expect(readyEvents).toHaveLength(1);
      expect(reviewEvents).toHaveLength(1);
    });

    it('ends as unavailable again when the model is still down, keeping the count of tries', async () => {
      const store = new InMemoryStore();
      const { userId, sessionId } = await unavailableReport(store);
      const llm = new ScriptedStructuredLlm(() =>
        Promise.reject(new LlmError('unavailable', 'still down', { transient: true })),
      );
      const { worker, reports } = makeWorker(llm, store, 0);

      await expect(worker.onReportRequested(requested(userId, sessionId))).rejects.toThrow();
      expect(await reports.findBySessionId(sessionId)).toMatchObject({
        status: 'unavailable',
        retryCount: 1,
      });
    });

    it('does nothing when there is no pending report to redo', async () => {
      const store = new InMemoryStore();
      const { userId, sessionId } = await seedEndedSession(store, 3);
      const llm = new FakeStructuredLlm();
      const { worker, reports } = makeWorker(llm, store);

      await worker.onReportRequested(requested(userId, sessionId));
      expect(llm.requests).toHaveLength(0);
      expect(await reports.findBySessionId(sessionId)).toBeNull();
    });
  });

  it('declares a second durable queue for "Try again" with DLQ routing', () => {
    const descriptor = Object.getOwnPropertyDescriptor(ReportWorker.prototype, 'onReportRequested');
    const fn = descriptor?.value as object;
    const meta = Reflect.getMetadataKeys(fn).map((k) => Reflect.getMetadata(k, fn));
    expect(REPORT_RETRY_QUEUE).toBe('conversation-svc.session.report_requested');
    expect(REPORT_RETRY_QUEUE).not.toBe(REPORT_QUEUE);
    expect(JSON.stringify(meta)).toContain(ROUTING_KEYS.SESSION_REPORT_REQUESTED);
    expect(JSON.stringify(meta)).toContain(EVENTS_DLX);
  });

  it('enqueues only session.report_ready when a ready report has no review items', async () => {
    const store = new InMemoryStore();
    const { userId, sessionId } = await seedEndedSession(store, 3);
    store.outbox.length = 0;

    const fallback = new FakeStructuredLlm();
    const llm = new ScriptedStructuredLlm((req, signal) =>
      req.purpose === 'report_analysis'
        ? Promise.resolve({
            summary: 'Bạn nói rõ ràng và tự nhiên.',
            corrections: [],
            vocabulary: [],
            goodPhrases: [],
          })
        : fallback.generateObject(req, signal),
    );
    const { worker, publisher, relay } = makeWorker(llm, store);

    await worker.onSessionEnded(
      createEnvelope(ROUTING_KEYS.SESSION_ENDED, {
        userId,
        sessionId,
        mode: 'free',
        durationSec: 45,
        turnCount: 3,
      }),
    );
    expect(store.outbox.map((e) => e.type)).toEqual([ROUTING_KEYS.SESSION_REPORT_READY]);

    await relay.kick();
    expect(publisher.published.map((e) => (e as { type: string }).type)).toEqual([
      ROUTING_KEYS.SESSION_REPORT_READY,
    ]);
  });

  it('never enqueues session.review_items_ready for a short report, even with turn mistakes', async () => {
    const store = new InMemoryStore();
    const { userId, sessionId } = await seedEndedSession(store, 2);
    const firstMessageId = store.messagesOf(sessionId)[0]?.id;
    if (!firstMessageId) throw new Error('expected learner message');
    await new InMemoryMistakeRepository(store).saveAll([
      {
        sessionId,
        messageId: firstMessageId,
        position: 0,
        kind: 'grammar',
        category: 'tense',
        changesMeaning: false,
        wrong: 'Yesterday I go to the supermarket.',
        corrected: 'Yesterday I went to the supermarket.',
        natural: 'Yesterday I went to the supermarket.',
        explanationVi: 'Dùng quá khứ đơn cho Yesterday.',
        mode: 'balanced',
        cardShown: true,
      },
    ]);
    store.outbox.length = 0;

    const { worker, reports, publisher, relay } = makeWorker(new FakeStructuredLlm(), store);
    await worker.onSessionEnded(
      createEnvelope(ROUTING_KEYS.SESSION_ENDED, {
        userId,
        sessionId,
        mode: 'free',
        durationSec: 20,
        turnCount: 2,
      }),
    );

    const saved = await reports.findBySessionId(sessionId);
    expect(saved?.status).toBe('short');
    expect(saved?.reviewItems.length).toBeGreaterThan(0);
    expect(store.outbox.map((e) => e.type)).toEqual([ROUTING_KEYS.SESSION_REPORT_READY]);

    await relay.kick();
    expect(publisher.published.map((e) => (e as { type: string }).type)).toEqual([
      ROUTING_KEYS.SESSION_REPORT_READY,
    ]);
  });

  it('puts words said unclearly in the report, the review items and the average, scoring once', async () => {
    const store = new InMemoryStore();
    const { userId, sessionId } = await seedEndedSession(store, 3);
    let calls = 0;
    const llm = new ScriptedStructuredLlm((request, signal) => {
      calls += 1;
      return calls === 1
        ? Promise.reject(new LlmError('unavailable', 'down', { transient: true }))
        : new FakeStructuredLlm().generateObject(request, signal);
    });
    const { worker, reports, recordings, scorer } = makeWorker(llm, store);
    const spoken = store.messagesOf(sessionId)[1];
    if (!spoken) throw new Error('expected a second message');
    spoken.audioKey = 'key-2';
    await recordings.put('key-2', Buffer.from('voice'), 'audio/webm');
    scorer.answers.set(spoken.content, scored(72, [['Turn'], ['three', 'wrong', 30]]));

    await worker.onSessionEnded(
      createEnvelope(ROUTING_KEYS.SESSION_ENDED, {
        userId,
        sessionId,
        mode: 'free',
        durationSec: 45,
        turnCount: 3,
      }),
    );

    const saved = await reports.findBySessionId(sessionId);
    expect(saved?.status).toBe('ready');
    expect(saved?.avgPronunciationScore).toBe(72);
    expect(saved?.corrections).toContainEqual(
      expect.objectContaining({ type: 'pronunciation', original: 'three', corrected: 'three' }),
    );
    expect(saved?.reviewItems).toContainEqual(
      expect.objectContaining({ group: 'pronunciation', answer: 'three' }),
    );
    expect(scorer.texts).toEqual([spoken.content]);
  });

  it('writes no outbox rows when a report ends as unavailable', async () => {
    const store = new InMemoryStore();
    const { userId, sessionId } = await seedEndedSession(store, 3);
    store.outbox.length = 0;

    const llm = new ScriptedStructuredLlm(() =>
      Promise.reject(new LlmError('blocked', 'policy blocked')),
    );
    const { worker, reports } = makeWorker(llm, store);

    await expect(
      worker.onSessionEnded(
        createEnvelope(ROUTING_KEYS.SESSION_ENDED, {
          userId,
          sessionId,
          mode: 'free',
          durationSec: 45,
          turnCount: 3,
        }),
      ),
    ).rejects.toThrow('report analysis failed: blocked');
    expect((await reports.findBySessionId(sessionId))?.status).toBe('unavailable');
    expect(store.outbox).toHaveLength(0);
  });
});
