import { ApiException } from '@echo-lingo/nest-common';
import type { HttpClient, HttpRequest } from '@echo-lingo/nest-common';

import { FALLBACK_LEVEL, LearnerProfileClient } from '../src/learners/learner-profile.client';

// T018 (feature 003): the learner's CEFR level comes from user-svc (research R9).

const USER_ID = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11';

function me(
  cefrLevel: string | null,
  extra: {
    preferredVoice?: string;
    speechRate?: string;
    saveRecordings?: boolean;
    correctionMode?: string;
    memoryEnabled?: boolean | null;
  } = {},
) {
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
      correctionMode: 'balanced',
      ...extra,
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

describe('LearnerProfileClient.profile (feature 004)', () => {
  it('returns level, voice, speed and recording consent from the same call', async () => {
    const { client, requests } = clientAnswering(() =>
      Promise.resolve(
        Response.json(
          me('B1', { preferredVoice: 'am_michael', speechRate: 'slow', saveRecordings: true }),
        ),
      ),
    );
    await expect(client.profile(USER_ID)).resolves.toEqual({
      cefrLevel: 'B1',
      goals: ['travel'],
      preferredVoice: 'am_michael',
      speechRate: 'slow',
      saveRecordings: true,
      correctionMode: 'balanced',
      memoryEnabled: false,
    });
    expect(requests).toHaveLength(1);
  });

  it.each([
    [true, true],
    [false, false],
    [null, false],
  ])(
    'memory %p in the profile counts as %p: never on without a yes (FR-015)',
    async (saved, on) => {
      const { client } = clientAnswering(() =>
        Promise.resolve(Response.json(me('B1', { memoryEnabled: saved }))),
      );
      await expect(client.profile(USER_ID)).resolves.toMatchObject({ memoryEnabled: on });
    },
  );

  it('does not cache: a profile change applies to the next turn', async () => {
    let answer = me('B1', { speechRate: 'normal' });
    const { client, requests } = clientAnswering(() => Promise.resolve(Response.json(answer)));
    await expect(client.profile(USER_ID)).resolves.toMatchObject({ speechRate: 'normal' });
    answer = me('B1', { speechRate: 'slow', saveRecordings: true });
    await expect(client.profile(USER_ID)).resolves.toMatchObject({
      speechRate: 'slow',
      saveRecordings: true,
    });
    expect(requests).toHaveLength(2);
  });

  it('uses the fallback level before onboarding and keeps the other settings', async () => {
    const { client } = clientAnswering(() => Promise.resolve(Response.json(me(null))));
    await expect(client.profile(USER_ID)).resolves.toMatchObject({
      cefrLevel: FALLBACK_LEVEL,
      preferredVoice: 'af_heart',
      saveRecordings: false,
    });
  });

  it('reads the correction mode on every call, never cached (feature 012)', async () => {
    let answer = me('B1', { correctionMode: 'balanced' });
    const { client, requests } = clientAnswering(() => Promise.resolve(Response.json(answer)));
    await expect(client.profile(USER_ID)).resolves.toMatchObject({ correctionMode: 'balanced' });
    answer = me('B1', { correctionMode: 'accuracy_first' });
    await expect(client.profile(USER_ID)).resolves.toMatchObject({
      correctionMode: 'accuracy_first',
    });
    expect(requests).toHaveLength(2);
  });

  it('falls back to Balanced when user-svc does not send a mode (older user-svc)', async () => {
    const body = me('B1');
    delete (body.profile as { correctionMode?: string }).correctionMode;
    const { client } = clientAnswering(() => Promise.resolve(Response.json(body)));
    await expect(client.profile(USER_ID)).resolves.toMatchObject({ correctionMode: 'balanced' });
  });

  it('answers 503 UPSTREAM_UNAVAILABLE when user-svc is down', async () => {
    const { client } = clientAnswering(() => Promise.reject(new Error('ECONNREFUSED')));
    await expect(client.profile(USER_ID)).rejects.toMatchObject({ code: 'UPSTREAM_UNAVAILABLE' });
  });
});
