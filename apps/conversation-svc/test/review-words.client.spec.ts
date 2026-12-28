import { randomUUID } from 'node:crypto';

import type { ReviewCardView } from '@echo-lingo/contracts';
import type { HttpClient, HttpRequest } from '@echo-lingo/nest-common';
import { Logger } from '@nestjs/common';

import { HttpReviewWordsClient } from '../src/weaknesses/review-words.client';

// T017 (feature 014, FR-017): review words are read from user-svc's queue, never changed.

const USER_ID = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11';

function card(kind: ReviewCardView['kind'], prompt: string): ReviewCardView {
  return {
    id: randomUUID(),
    kind,
    group: 'vocabulary',
    prompt,
    answer: 'nghĩa',
    state: 0,
    reps: 0,
    due: '2026-12-22T00:00:00.000Z',
  };
}

function clientAnswering(answer: () => Promise<Response>) {
  const requests: HttpRequest[] = [];
  const http: HttpClient = {
    send: (request) => {
      requests.push(request);
      return answer();
    },
  };
  return {
    client: new HttpReviewWordsClient(http, { USER_SVC_URL: 'http://user-svc:4001' }),
    requests,
  };
}

const answeringCards = (cards: ReviewCardView[]) =>
  clientAnswering(() => Promise.resolve(Response.json({ cards })));

describe('HttpReviewWordsClient', () => {
  it('reads the queue once as the learner and sends no write request (SC-005)', async () => {
    const { client, requests } = answeringCards([card('word', 'reserve')]);
    await expect(client.words(USER_ID)).resolves.toEqual(['reserve']);
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ method: 'GET', headers: { 'x-user-id': USER_ID } });
    expect(requests[0]?.body).toBeUndefined();
    expect(String(requests[0]?.url)).toBe('http://user-svc:4001/review/queue?limit=20');
  });

  it('passes on a shorter time limit, so a reply does not wait for the words', async () => {
    const { client, requests } = answeringCards([]);
    await client.words(USER_ID, 300);
    expect(requests[0]?.timeoutMs).toBe(300);
  });

  it('keeps words and phrases that can be target words, in queue order, at most 5', async () => {
    const { client } = answeringCards([
      card('mistake', 'I go yesterday'),
      card('word', 'Reserve'),
      card('phrase', 'as soon as'),
      card('phrase', 'I would like to book a table, please.'),
      card('word', 'reserve'),
      card('word', 'available'),
      card('word', 'refund'),
      card('word', 'receipt'),
      card('word', 'warranty'),
    ]);
    await expect(client.words(USER_ID)).resolves.toEqual([
      'reserve',
      'as soon as',
      'available',
      'refund',
      'receipt',
    ]);
  });

  it.each([
    ['unreachable', () => Promise.reject(new Error('ECONNREFUSED secret'))],
    ['an error status', () => Promise.resolve(new Response('secret', { status: 500 }))],
    ['an unexpected body', () => Promise.resolve(Response.json({ secret: true }))],
    ['a body that is not JSON', () => Promise.resolve(new Response('secret'))],
  ])('gives no words and a warning without data when user-svc is %s', async (_name, answer) => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    try {
      await expect(clientAnswering(answer).client.words(USER_ID)).resolves.toEqual([]);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(warn.mock.calls)).not.toMatch(new RegExp(`secret|${USER_ID}`));
    } finally {
      warn.mockRestore();
    }
  });
});
