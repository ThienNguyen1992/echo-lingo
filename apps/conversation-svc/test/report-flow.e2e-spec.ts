import { randomUUID } from 'node:crypto';

import { ROUTING_KEYS, USER_ID_HEADER } from '@echo-lingo/contracts';
import type { EventEnvelope } from '@echo-lingo/contracts';
import { OutboxRelay } from '@echo-lingo/nest-common/messaging';
import { Logger } from '@nestjs/common';
import request from 'supertest';

import { LlmError } from '../src/llm/llm-provider';
import { StructuredLlm } from '../src/llm/structured-llm';
import { ReportWorker } from '../src/reports/report.worker';

import { VideoTurns } from './support/video-turns';

// FB-25 (feature 010): end-to-end report pipeline inside conversation-svc without RabbitMQ:
// POST /sessions/:id/end → OutboxRelay → ReportWorker → saved report → OutboxRelay → GET report.
describe('End-to-end report pipeline via outbox and ReportWorker (FB-25)', () => {
  const v = new VideoTurns();
  const dispatched = new Set<string>();
  const dlq: Array<{
    event: EventEnvelope<'session.ended' | 'session.report_requested'>;
    error: unknown;
  }> = [];

  beforeAll(() => v.start());
  afterAll(() => v.stop());

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  async function flushOutboxAndRunWorker(): Promise<void> {
    const relay = v.t.app.get(OutboxRelay);
    const worker = v.t.app.get(ReportWorker);
    await relay.kick();

    const fresh = v.t.events.published
      .map((item) => item as EventEnvelope)
      .filter((event) => !dispatched.has(event.eventId));

    for (const event of fresh) {
      try {
        if (event.type === ROUTING_KEYS.SESSION_ENDED) {
          dispatched.add(event.eventId);
          await worker.onSessionEnded(event as EventEnvelope<'session.ended'>);
        } else if (event.type === ROUTING_KEYS.SESSION_REPORT_REQUESTED) {
          dispatched.add(event.eventId);
          await worker.onReportRequested(event as EventEnvelope<'session.report_requested'>);
        }
      } catch (error) {
        // Broker rejects exhausted / permanent failures to english.events.dead (DLQ).
        dlq.push({
          event: event as EventEnvelope<'session.ended' | 'session.report_requested'>,
          error,
        });
      }
    }

    await relay.kick();
  }

  function publishedReportReadyFor(sessionId: string) {
    return v.t.events.published
      .map((item) => item as EventEnvelope<'session.report_ready'>)
      .filter(
        (event) =>
          event.type === ROUTING_KEYS.SESSION_REPORT_READY && event.payload.sessionId === sessionId,
      );
  }

  function publishedReviewItemsFor(sessionId: string) {
    return v.t.events.published
      .map((item) => item as EventEnvelope<'session.review_items_ready'>)
      .filter(
        (event) =>
          event.type === ROUTING_KEYS.SESSION_REVIEW_ITEMS_READY &&
          event.payload.sessionId === sessionId,
      );
  }

  it('produces a full ready report: POST /end → 202 pending → outbox/worker → 200 ready + report_ready event', async () => {
    const id = await v.session();
    await v.turn(id, 'Yesterday I go to the supermarket.');
    await v.turn(id, 'I bought apples and bread there.');
    await v.turn(id, 'Then I cooked dinner at home.');

    await request(v.t.app.getHttpServer())
      .post(`/sessions/${id}/end`)
      .set(USER_ID_HEADER, v.userId)
      .expect(200);

    const pending = await request(v.t.app.getHttpServer())
      .get(`/sessions/${id}/report`)
      .set(USER_ID_HEADER, v.userId)
      .expect(202);
    expect(pending.body).toEqual({ sessionId: id, status: 'pending' });

    await flushOutboxAndRunWorker();

    const ready = await request(v.t.app.getHttpServer())
      .get(`/sessions/${id}/report`)
      .set(USER_ID_HEADER, v.userId)
      .expect(200);
    expect(ready.body).toMatchObject({
      sessionId: id,
      status: 'ready',
      avgPronunciationScore: null,
    });
    expect(ready.body.corrections.length).toBeGreaterThan(0);
    expect(ready.body.vocabulary.length).toBeGreaterThan(0);
    expect(publishedReportReadyFor(id)).toHaveLength(1);
    const reviewEvents = publishedReviewItemsFor(id);
    expect(reviewEvents).toHaveLength(1);
    expect(reviewEvents[0]?.payload.userId).toBe(v.userId);
    expect(reviewEvents[0]?.payload.items.length).toBeGreaterThan(0);
  });

  it('produces a short report without calling the LLM when the learner has fewer than 3 turns', async () => {
    const id = await v.session();
    await v.turn(id, 'Hello Sam.');
    await v.turn(id, 'Goodbye.');

    const llm = v.t.app.get(StructuredLlm);
    const spy = jest.spyOn(llm, 'generateObject');

    await request(v.t.app.getHttpServer())
      .post(`/sessions/${id}/end`)
      .set(USER_ID_HEADER, v.userId)
      .expect(200);

    await flushOutboxAndRunWorker();

    expect(spy).not.toHaveBeenCalled();
    const res = await request(v.t.app.getHttpServer())
      .get(`/sessions/${id}/report`)
      .set(USER_ID_HEADER, v.userId)
      .expect(200);
    expect(res.body).toMatchObject({ sessionId: id, status: 'short', corrections: [] });
    expect(publishedReportReadyFor(id)).toHaveLength(1);
    expect(publishedReviewItemsFor(id)).toHaveLength(0);
  });

  it('retries on transient LLM failures and completes the report cleanly once recovered', async () => {
    const id = await v.session();
    await v.turn(id, 'Yesterday I go to Da Nang.');
    await v.turn(id, 'The beach was very peaceful.');
    await v.turn(id, 'We ate fresh seafood together.');

    const llm = v.t.app.get(StructuredLlm);
    const original = llm.generateObject.bind(llm);
    let calls = 0;
    jest.spyOn(llm, 'generateObject').mockImplementation((req, signal) => {
      calls += 1;
      if (calls <= 2) {
        return Promise.reject(new LlmError('rate_limited', 'temporary limit', { transient: true }));
      }
      return original(req, signal);
    });

    await request(v.t.app.getHttpServer())
      .post(`/sessions/${id}/end`)
      .set(USER_ID_HEADER, v.userId)
      .expect(200);

    const dlqBefore = dlq.length;
    await flushOutboxAndRunWorker();

    expect(calls).toBe(4); // 2 failures, the analysis, then the practice call
    expect(dlq).toHaveLength(dlqBefore);
    const res = await request(v.t.app.getHttpServer())
      .get(`/sessions/${id}/report`)
      .set(USER_ID_HEADER, v.userId)
      .expect(200);
    expect(res.body).toMatchObject({ sessionId: id, status: 'ready' });
    expect(publishedReportReadyFor(id)).toHaveLength(1);
  }, 15_000);

  /**
   * Makes only the report analysis fail (the mistake cards of a turn keep working) until `recover()`.
   * `reports` counts the analysis calls.
   */
  function failReportAnalysis(error: () => Promise<unknown>) {
    const llm = v.t.app.get(StructuredLlm);
    const original = llm.generateObject.bind(llm);
    const state = { failing: true };
    const reports = jest.fn(error);
    jest.spyOn(llm, 'generateObject').mockImplementation((req, signal) => {
      const analysis = req.purpose === 'report_analysis';
      if (analysis && state.failing) return reports();
      return original(req, signal);
    });
    return {
      reports,
      recover: () => {
        state.failing = false;
      },
    };
  }

  const getReport = (id: string, userId = v.userId) =>
    request(v.t.app.getHttpServer()).get(`/sessions/${id}/report`).set(USER_ID_HEADER, userId);
  const retry = (id: string, userId = v.userId) =>
    request(v.t.app.getHttpServer())
      .post(`/sessions/${id}/report/retry`)
      .set(USER_ID_HEADER, userId);

  async function endedSession(): Promise<string> {
    const id = await v.session();
    await v.turn(id, 'First turn in this session.');
    await v.turn(id, 'Second turn in this session.');
    await v.turn(id, 'Third turn in this session.');
    await request(v.t.app.getHttpServer())
      .post(`/sessions/${id}/end`)
      .set(USER_ID_HEADER, v.userId)
      .expect(200);
    return id;
  }

  it('sends permanent LLM failures to DLQ, then shows the report as unavailable with 3 tries left', async () => {
    const spy = failReportAnalysis(() =>
      Promise.reject(new LlmError('blocked', 'policy blocked')),
    ).reports;
    const id = await endedSession();

    const dlqBefore = dlq.length;
    await flushOutboxAndRunWorker();

    expect(spy).toHaveBeenCalledTimes(1);
    expect(dlq).toHaveLength(dlqBefore + 1);
    expect(dlq.at(-1)?.event.payload.sessionId).toBe(id);
    expect(publishedReportReadyFor(id)).toHaveLength(0);
    expect(publishedReviewItemsFor(id)).toHaveLength(0);

    const res = await getReport(id).expect(200);
    expect(res.body).toEqual({ sessionId: id, status: 'unavailable', retriesLeft: 3 });
  });

  it('"Try again" makes the report once the model is back, with one report_ready (FR-031)', async () => {
    const failing = failReportAnalysis(() =>
      Promise.reject(new LlmError('blocked', 'policy blocked')),
    );
    const id = await endedSession();
    await flushOutboxAndRunWorker();
    expect((await getReport(id).expect(200)).body.status).toBe('unavailable');

    failing.recover();
    const accepted = await retry(id).expect(202);
    expect(accepted.body).toEqual({ sessionId: id, status: 'pending', retriesLeft: 2 });
    // The page asks again at once: the report is being made, not "not found" (a retry is long after the end).
    expect((await getReport(id).expect(202)).body).toEqual({ sessionId: id, status: 'pending' });

    await flushOutboxAndRunWorker();
    expect((await getReport(id).expect(200)).body).toMatchObject({
      sessionId: id,
      status: 'ready',
    });
    expect(publishedReportReadyFor(id)).toHaveLength(1);
    expect(publishedReviewItemsFor(id)).toHaveLength(1);
    // A report that is finished cannot be tried again.
    await retry(id).expect(409);
  });

  it('refuses the fourth "Try again" with 429 and a stranger or an open report with 404 or 409', async () => {
    failReportAnalysis(() => Promise.reject(new LlmError('blocked', 'policy blocked')));
    const id = await endedSession();
    await flushOutboxAndRunWorker();

    await retry(id, randomUUID()).expect(404);
    for (const retriesLeft of [2, 1, 0]) {
      expect((await retry(id).expect(202)).body.retriesLeft).toBe(retriesLeft);
      await flushOutboxAndRunWorker();
      expect((await getReport(id).expect(200)).body.status).toBe('unavailable');
    }
    expect((await getReport(id).expect(200)).body.retriesLeft).toBe(0);
    await retry(id).expect(429);
    // Nothing was published for the refused press.
    const requested = v.t.events.published.filter(
      (e) =>
        (e as EventEnvelope).type === ROUTING_KEYS.SESSION_REPORT_REQUESTED &&
        (e as EventEnvelope<'session.report_requested'>).payload.sessionId === id,
    );
    expect(requested).toHaveLength(3);
  });

  it('answers 404 for "Try again" on a session without a report, and 404 for another learner\'s session', async () => {
    const open = await v.session();
    await retry(open).expect(404);
    await retry('not-a-uuid').expect(404);
  });

  it('a failed or slow analysis does not delay the next conversation (FR-024)', async () => {
    failReportAnalysis(
      () =>
        new Promise((_resolve, reject) =>
          setTimeout(() => reject(new LlmError('blocked', 'policy blocked')), 300),
        ),
    );
    await endedSession();
    let reportDone = false;
    const slowReport = flushOutboxAndRunWorker().then(() => {
      reportDone = true;
    }); // not awaited: it runs in the background, as in production

    const next = await v.session();
    await v.turn(next, 'Hello again, I am ready for another talk.');
    expect(reportDone).toBe(false); // the new conversation was answered while the report was still failing

    await slowReport;
    expect(reportDone).toBe(true);
  });

  it('publishes only session.report_ready when a ready report has zero review items', async () => {
    const llm = v.t.app.get(StructuredLlm);
    const original = llm.generateObject.bind(llm);
    jest.spyOn(llm, 'generateObject').mockImplementation((req, signal) => {
      if (req.purpose === 'report_analysis') {
        return Promise.resolve({
          summary: 'Cuộc trò chuyện mượt mà, không có mục cần ôn.',
          corrections: [],
          vocabulary: [],
          goodPhrases: [],
        });
      }
      return original(req, signal);
    });

    const id = await endedSession();
    await flushOutboxAndRunWorker();

    expect((await getReport(id).expect(200)).body.status).toBe('ready');
    expect(publishedReportReadyFor(id)).toHaveLength(1);
    expect(publishedReviewItemsFor(id)).toHaveLength(0);
  });
});
