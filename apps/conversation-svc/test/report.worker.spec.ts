import { randomUUID } from 'node:crypto';

import { createEnvelope, EVENTS_DLX, EVENTS_EXCHANGE, ROUTING_KEYS } from '@echo-lingo/contracts';
import { Logger } from '@nestjs/common';

import { OutboxRelay } from '../src/events/outbox-relay';
import type { LearnerProfileClient } from '../src/learners/learner-profile.client';
import { FakeStructuredLlm } from '../src/llm/fake-structured.llm';
import { LlmError } from '../src/llm/llm-provider';
import { StructuredLlm } from '../src/llm/structured-llm';
import type { StructuredRequest } from '../src/llm/structured-llm';
import { PromptBundle } from '../src/prompts/prompt-bundle';
import { REPORT_QUEUE, ReportWorker } from '../src/reports/report.worker';
import { SessionReportBuilder } from '../src/reports/session-report.builder';
import { TranscriptAnalyzer } from '../src/reports/transcript-analyzer';

import {
  InMemoryMessageRepository,
  InMemoryMistakeRepository,
  InMemoryOutboxRepository,
  InMemorySessionReportRepository,
  InMemorySessionRepository,
  InMemoryStore,
} from './support/in-memory-repositories';
import { RecordingOutboxPublisher } from './support/test-app';

const bundle = PromptBundle.load();

class ScriptedStructuredLlm extends StructuredLlm {
  calls = 0;
  constructor(private readonly fn: (req: StructuredRequest) => Promise<unknown>) {
    super();
  }
  generateObject(request: StructuredRequest): Promise<unknown> {
    this.calls += 1;
    return this.fn(request);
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
  const learners = {
    pronunciationAverage: jest.fn().mockResolvedValue(88),
  } as unknown as LearnerProfileClient;
  const analyzer = new TranscriptAnalyzer(llm, bundle, { TOPIC_GENERATION_TIMEOUT_MS: 5000 });
  const builder = new SessionReportBuilder(analyzer, learners);
  const reports = new InMemorySessionReportRepository(store);
  const worker = new ReportWorker(
    new InMemorySessionRepository(store),
    new InMemoryMessageRepository(store),
    new InMemoryMistakeRepository(store),
    reports,
    builder,
    relay,
    { maxRetries, retryDelayMs: 0 },
  );
  return { worker, reports, publisher, relay };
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
    expect(saved?.avgPronunciationScore).toBe(88);
    expect(publisher.published).toHaveLength(1);
    expect((publisher.published[0] as { type: string }).type).toBe(
      ROUTING_KEYS.SESSION_REPORT_READY,
    );

    // Redelivered event (same or different eventId for same session) does not rebuild or republish.
    await worker.onSessionEnded({ ...envelope, eventId: randomUUID() });
    await relay.kick();
    expect(llm.requests).toHaveLength(1);
    expect(publisher.published).toHaveLength(1);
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

    expect(llm.calls).toBe(3);
    expect((await reports.findBySessionId(sessionId))?.status).toBe('ready');
  });

  it('rejects permanent errors and exhausted transient errors so RabbitMQ moves them to DLQ', async () => {
    const store = new InMemoryStore();
    const { userId, sessionId } = await seedEndedSession(store, 3);

    const permanentLlm = new ScriptedStructuredLlm(() =>
      Promise.reject(new LlmError('blocked', 'policy blocked')),
    );
    const { worker: permWorker, reports } = makeWorker(permanentLlm, store, 2);
    await expect(
      permWorker.onSessionEnded(
        createEnvelope(ROUTING_KEYS.SESSION_ENDED, {
          userId,
          sessionId,
          mode: 'free',
          durationSec: 20,
          turnCount: 3,
        }),
      ),
    ).rejects.toThrow('blocked');
    expect(permanentLlm.calls).toBe(1); // permanent failure does not retry
    expect(await reports.findBySessionId(sessionId)).toBeNull();

    const transientLlm = new ScriptedStructuredLlm(() =>
      Promise.reject(new LlmError('unavailable', 'still down', { transient: true })),
    );
    const { worker: exhaustedWorker } = makeWorker(transientLlm, store, 2);
    await expect(
      exhaustedWorker.onSessionEnded(
        createEnvelope(ROUTING_KEYS.SESSION_ENDED, {
          userId,
          sessionId,
          mode: 'free',
          durationSec: 20,
          turnCount: 3,
        }),
      ),
    ).rejects.toThrow('unavailable');
    expect(transientLlm.calls).toBe(3); // 1 initial + 2 retries, then rejected to DLQ
  });
});
