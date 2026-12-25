import { randomUUID } from 'node:crypto';

import { createEnvelope, ROUTING_KEYS, USER_ID_HEADER } from '@echo-lingo/contracts';
import request from 'supertest';

import { ReviewItemsConsumer } from '../src/review/review-items.consumer';

import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

describe('Spaced review end-to-end (T012, SC-006)', () => {
  let testApp: TestApp;
  let learnerA: string;
  let learnerB: string;

  beforeAll(async () => {
    testApp = await createTestApp();
    const register = async (prefix: string) => {
      const res = await request(testApp.app.getHttpServer())
        .post('/auth/register')
        .send({
          email: `${prefix}-${randomUUID().slice(0, 8)}@example.com`,
          password: 'password-123',
        })
        .expect(201);
      return res.body.user.id as string;
    };
    learnerA = await register('rev-a');
    learnerB = await register('rev-b');
  });

  afterAll(() => testApp.close());

  it('imports items from event, serves queue & summary, rates once, removes card, enforces ownership, and never logs text', async () => {
    const consumer = testApp.app.get(ReviewItemsConsumer);
    const http = testApp.app.getHttpServer();
    const sessionId = randomUUID();

    await consumer.onReviewItemsReady(
      createEnvelope(ROUTING_KEYS.SESSION_REVIEW_ITEMS_READY, {
        userId: learnerA,
        sessionId,
        items: [
          {
            itemKey: '1111111111111111',
            kind: 'mistake',
            group: 'grammar',
            prompt: 'She go to work by bus.',
            answer: 'She goes to work by bus.',
            example: 'He goes to work early.',
          },
          {
            itemKey: '2222222222222222',
            kind: 'word',
            group: 'vocabulary',
            prompt: 'commute',
            answer: 'đi lại hằng ngày',
          },
        ],
      }),
    );

    const summaryBefore = await request(http)
      .get('/review/summary')
      .set(USER_ID_HEADER, learnerA)
      .expect(200);
    expect(summaryBefore.headers['cache-control']).toBe('no-store');
    expect(summaryBefore.body).toEqual({
      dueNow: 0,
      newAvailable: 2,
      total: 2,
      reviewedToday: 0,
      retention30d: null,
      nextDue: null,
    });

    const queue = await request(http)
      .get('/review/queue?limit=20')
      .set(USER_ID_HEADER, learnerA)
      .expect(200);
    expect(queue.body.cards).toHaveLength(2);
    // Feature 014 (SC-005): a practice session reads this queue, and reading changes nothing.
    const summaryRead = await request(http).get('/review/summary').set(USER_ID_HEADER, learnerA);
    expect(summaryRead.body).toEqual(summaryBefore.body);
    const [firstCard, secondCard] = queue.body.cards as Array<{
      id: string;
      prompt: string;
      answer: string;
      example?: string;
      reps: number;
    }>;
    if (!firstCard || !secondCard) throw new Error('expected two cards in queue');
    expect(firstCard.example).toBe('He goes to work early.');
    expect(secondCard.example).toBeUndefined();

    // Query validation
    await request(http).get('/review/queue?limit=0').set(USER_ID_HEADER, learnerA).expect(400);
    await request(http).get('/review/queue?limit=21').set(USER_ID_HEADER, learnerA).expect(400);

    // Stranger gets 404 on rating and delete; their own summary is zero
    await request(http)
      .post(`/review/cards/${firstCard.id}/rating`)
      .set(USER_ID_HEADER, learnerB)
      .send({ rating: 3, expectedReps: 0, matched: true })
      .expect(404);
    await request(http)
      .delete(`/review/cards/${firstCard.id}`)
      .set(USER_ID_HEADER, learnerB)
      .expect(404);
    expect(
      (await request(http).get('/review/summary').set(USER_ID_HEADER, learnerB).expect(200)).body
        .total,
    ).toBe(0);

    // Learner rates firstCard Good -> 200; stale expectedReps -> 409 CARD_CHANGED
    const rated = await request(http)
      .post(`/review/cards/${firstCard.id}/rating`)
      .set(USER_ID_HEADER, learnerA)
      .send({ rating: 3, expectedReps: 0, matched: true })
      .expect(200);
    expect(rated.body).toMatchObject({ id: firstCard.id, reps: 1 });
    expect(rated.body.state).toBeGreaterThan(0);

    const stale = await request(http)
      .post(`/review/cards/${firstCard.id}/rating`)
      .set(USER_ID_HEADER, learnerA)
      .send({ rating: 3, expectedReps: 0, matched: true })
      .expect(409);
    expect(stale.body).toMatchObject({ code: 'CARD_CHANGED' });

    // Remove secondCard -> 204 idempotently
    await request(http)
      .delete(`/review/cards/${secondCard.id}`)
      .set(USER_ID_HEADER, learnerA)
      .expect(204);
    await request(http)
      .delete(`/review/cards/${secondCard.id}`)
      .set(USER_ID_HEADER, learnerA)
      .expect(204);

    const summaryAfter = await request(http)
      .get('/review/summary')
      .set(USER_ID_HEADER, learnerA)
      .expect(200);
    expect(summaryAfter.body).toMatchObject({
      dueNow: 0,
      newAvailable: 0,
      total: 1,
      reviewedToday: 1,
      retention30d: 1,
    });
    expect(summaryAfter.body.nextDue).not.toBeNull();

    // SC-006: no card prompt/answer or typed text appears anywhere in logs or stored review logs
    const logsBlob = testApp.logLines.join('\n');
    expect(logsBlob).not.toContain('She go to work by bus');
    expect(logsBlob).not.toContain('She goes to work by bus');
    expect(logsBlob).not.toContain('đi lại hằng ngày');
    for (const entry of testApp.store.reviewLogs) {
      expect(Object.keys(entry)).not.toContain('typedAnswer');
    }
  });
});
