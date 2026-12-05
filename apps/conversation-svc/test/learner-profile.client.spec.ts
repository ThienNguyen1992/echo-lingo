import { ApiException } from '@echo-lingo/nest-common';
import type { HttpClient, HttpRequest } from '@echo-lingo/nest-common';

import { FALLBACK_LEVEL, LearnerProfileClient } from '../src/learners/learner-profile.client';

// T018 (feature 003): the learner's CEFR level comes from user-svc (research R9).

const USER_ID = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11';

function me(cefrLevel: string | null) {
  return {
    id: USER_ID,
    email: 'learner@example.test',
    emailVerified: true,
    hasPassword: true,
    linkedProviders: [],
    profile: {
      displayName: 'Lan',
      cefrLevel,
      goals: ['travel'],
      preferredVoice: 'af_heart',
      speechRate: 'normal',
      saveRecordings: false,
      nativeLanguage: 'vi',
      avatarUrl: null,
      onboardingCompleted: cefrLevel !== null,
    },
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
  const client = new LearnerProfileClient(http, { USER_SVC_URL: 'http://user-svc:4001' });
  return { client, requests };
}

describe('LearnerProfileClient', () => {
  it('asks GET /users/me as the learner and returns the level', async () => {
    const { client, requests } = clientAnswering(() => Promise.resolve(Response.json(me('B2'))));
    await expect(client.level(USER_ID)).resolves.toBe('B2');
    expect(requests[0]).toMatchObject({ method: 'GET', headers: { 'x-user-id': USER_ID } });
    expect(String(requests[0]?.url)).toBe('http://user-svc:4001/users/me');
  });

  it('falls back to A2 before onboarding sets a level', async () => {
    const { client } = clientAnswering(() => Promise.resolve(Response.json(me(null))));
    await expect(client.level(USER_ID)).resolves.toBe(FALLBACK_LEVEL);
  });

  it.each([
    ['unreachable', () => Promise.reject(new Error('ECONNREFUSED'))],
    ['an error status', () => Promise.resolve(new Response('', { status: 500 }))],
    ['an unexpected body', () => Promise.resolve(Response.json({ id: 'nope' }))],
  ])('answers 503 UPSTREAM_UNAVAILABLE when user-svc is %s', async (_name, answer) => {
    const { client } = clientAnswering(answer);
    const failure = await client.level(USER_ID).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ApiException);
    expect(failure).toMatchObject({ code: 'UPSTREAM_UNAVAILABLE' });
    expect((failure as ApiException).getStatus()).toBe(503);
  });
});
