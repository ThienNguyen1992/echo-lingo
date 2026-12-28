import { randomUUID } from 'node:crypto';

import { SessionDetail, USER_ID_HEADER } from '@echo-lingo/contracts';
import type { CorrectionMode } from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import request from 'supertest';

import { TrackTargetWordsStep } from '../src/turns/steps/track-target-words.step';
import type { TurnContext } from '../src/turns/turn-step';

import { baseUrlOf, postTurn } from './support/sse';
import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T017 (feature 012, US2): each turn reads the learner's correction mode from the profile, never
// cached, so a switch between two turns changes the mode the second turn uses (FR-004, FR-006).

describe('correction mode of a turn', () => {
  let t: TestApp;
  let baseUrl: string;
  const userId = randomUUID();
  /** The mode the chain carried when it reached the step after the mode step, per turn. */
  let seen: (CorrectionMode | undefined)[];

  beforeAll(async () => {
    t = await createTestApp();
    baseUrl = await baseUrlOf(t.app);
    const step = t.app.get(TrackTargetWordsStep);
    const original = step.handle.bind(step);
    jest.spyOn(step, 'handle').mockImplementation((context: TurnContext, next) => {
      seen.push(context.correctionMode);
      return original(context, next);
    });
  });

  beforeEach(() => {
    seen = [];
    t.learners.correctionMode = 'balanced';
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    await t.close();
  });

  async function startSession(): Promise<string> {
    const res = await request(t.app.getHttpServer())
      .post('/sessions')
      .set(USER_ID_HEADER, userId)
      .send({ mode: 'free' })
      .expect(201);
    return SessionDetail.parse(res.body).id;
  }

  async function say(sessionId: string, text: string, voice = false): Promise<void> {
    const res = await postTurn(baseUrl, userId, sessionId, { text, voice });
    expect(res.status).toBe(200);
    await res.text();
  }

  it('uses Balanced when the profile has not chosen another mode', async () => {
    const id = await startSession();
    await say(id, 'Hello there');
    expect(seen).toEqual(['balanced']);
  });

  it.each<CorrectionMode>(['fluency_first', 'balanced', 'accuracy_first'])(
    'carries %s from the profile',
    async (mode) => {
      t.learners.correctionMode = mode;
      const id = await startSession();
      await say(id, 'I like music');
      expect(seen).toEqual([mode]);
    },
  );

  it('reads the profile again on every turn: a switch between two turns applies to the next', async () => {
    const id = await startSession();
    t.learners.correctionMode = 'fluency_first';
    await say(id, 'First message');
    t.learners.correctionMode = 'accuracy_first';
    await say(id, 'Second message');
    t.learners.correctionMode = 'balanced';
    await say(id, 'Third message');
    expect(seen).toEqual(['fluency_first', 'accuracy_first', 'balanced']);
  });

  it('applies a switch made in the middle of a session, also to a spoken-style turn with voice on', async () => {
    const id = await startSession();
    await say(id, 'Before the switch', true);
    t.learners.correctionMode = 'accuracy_first';
    await say(id, 'After the switch', true);
    expect(seen).toEqual(['balanced', 'accuracy_first']);
  });

  it('still answers when the profile cannot be read, with no mode for that turn', async () => {
    const id = await startSession();
    jest
      .spyOn(t.learners, 'profile')
      .mockRejectedValueOnce(new ApiException(503, 'UPSTREAM_UNAVAILABLE', 'down'));
    const res = await postTurn(baseUrl, userId, id, { text: 'Hello again', voice: false });
    const body = await res.text();
    expect(res.status).toBe(200);
    expect(body).toContain('event: done');
    expect(seen).toEqual([undefined]);
  });

  it('does not hold the reply for a profile that never comes (T071)', async () => {
    const id = await startSession();
    jest.spyOn(t.learners, 'profile').mockReturnValueOnce(new Promise(() => undefined));
    const started = Date.now();
    await say(id, 'Hello again');
    expect(Date.now() - started).toBeLessThan(2000);
    expect(seen).toEqual([undefined]);
  });
});
