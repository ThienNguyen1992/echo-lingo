import { describe, expect, it } from 'vitest';

import {
  CONVERSATION_ERROR_CODES,
  CreateSessionRequest,
  DEFAULT_SESSION_LENGTH_MIN,
  HostTurnRequest,
  MC_STAGES,
  McAdvanceRequest,
  McStateEvent,
  SERVER_EVENTS,
  SessionDetail,
  SessionPlan,
  TurnStreamEvent,
} from '../src/index.js';

const ID = '3f1c3f5e-8d4e-4a53-9b7e-0a1b2c3d4e5f';
const plan = {
  lengthMin: 10,
  role: 'partner',
  stage: 'greeting',
  stageIndex: 0,
  stageTurns: 0,
  stageStartedAt: '2026-12-20T10:00:00.000Z',
  startedAt: '2026-12-20T10:00:00.000Z',
  endsAt: '2026-12-20T10:10:00.000Z',
  warmupSkipped: false,
  hostTurnDue: null,
  practice: null,
};

describe('SessionPlan (feature 009)', () => {
  it('accepts a plan of every stage and length', () => {
    for (const [stageIndex, stage] of MC_STAGES.entries()) {
      for (const lengthMin of [5, 10, 15, 20]) {
        expect(SessionPlan.safeParse({ ...plan, stage, stageIndex, lengthMin }).success).toBe(true);
      }
    }
  });

  it.each([
    ['a length that is not offered', { lengthMin: 7 }],
    ['an unknown stage', { stage: 'bonus' }],
    ['an unknown role', { role: 'teacher' }],
    ['a stage index past the last stage', { stageIndex: 5 }],
    ['an empty practice sentence', { practice: { text: '' } }],
    ['a host turn that does not exist', { hostTurnDue: 'greeting' }],
  ])('refuses %s', (_name, change) => {
    expect(SessionPlan.safeParse({ ...plan, ...change }).success).toBe(false);
  });

  it('allows a practice sentence and a due host turn', () => {
    const due = { ...plan, hostTurnDue: 'feedback', practice: { text: 'I went home.' } };
    expect(SessionPlan.safeParse(due).success).toBe(true);
  });

  it('uses 10 minutes by default', () => {
    expect(DEFAULT_SESSION_LENGTH_MIN).toBe(10);
  });
});

describe('create request and session views', () => {
  it('takes an optional length on every mode', () => {
    expect(CreateSessionRequest.safeParse({ mode: 'free' }).success).toBe(true);
    expect(CreateSessionRequest.safeParse({ mode: 'free', lengthMin: 5 }).success).toBe(true);
    expect(
      CreateSessionRequest.safeParse({ mode: 'topic', topicId: ID, lengthMin: 15 }).success,
    ).toBe(true);
    expect(CreateSessionRequest.safeParse({ mode: 'free', lengthMin: 25 }).success).toBe(false);
    expect(CreateSessionRequest.safeParse({ mode: 'free', lengthMin: 5, extra: 1 }).success).toBe(
      false,
    );
  });

  it('reads an old session as having no plan', () => {
    const old = SessionDetail.parse({
      id: ID,
      mode: 'free',
      status: 'ended',
      cefrLevel: 'B1',
      startedAt: '2026-01-01T10:00:00.000Z',
      endedAt: '2026-01-01T10:05:00.000Z',
      durationSec: 300,
      turnCount: 3,
      messages: [],
    });
    expect(old.plan ?? null).toBeNull();
    expect(old.lengthMin ?? null).toBeNull();
    expect(old.role ?? null).toBeNull();
  });

  it('has the two new error codes', () => {
    expect(CONVERSATION_ERROR_CODES.MC_NOT_DUE).toBe('MC_NOT_DUE');
    expect(CONVERSATION_ERROR_CODES.MC_NOT_ACTIVE).toBe('MC_NOT_ACTIVE');
  });
});

describe('plan events', () => {
  it('checks the mc:state payload and the mc:advance request', () => {
    const state = { sessionId: ID, plan, serverNow: '2026-12-20T10:00:01.000Z' };
    expect(McStateEvent.safeParse(state).success).toBe(true);
    expect(
      McStateEvent.safeParse({ sessionId: ID, state: 'x', step: 0, totalSteps: 5 }).success,
    ).toBe(false);
    expect(McAdvanceRequest.safeParse({ sessionId: ID, action: 'skip_warmup' }).success).toBe(true);
    expect(McAdvanceRequest.safeParse({ sessionId: ID, action: 'host_turn' }).success).toBe(true);
    expect(McAdvanceRequest.safeParse({ sessionId: ID }).success).toBe(false);
    expect(SERVER_EVENTS.MC_STATE).toBe('mc:state');
  });

  it('parses the new turn stream events', () => {
    const mc = { event: 'mc', data: { plan, serverNow: '2026-12-20T10:00:01.000Z' } };
    const ended = { event: 'ended', data: { durationSec: 600, turnCount: 12 } };
    expect(TurnStreamEvent.safeParse(mc).success).toBe(true);
    expect(TurnStreamEvent.safeParse(ended).success).toBe(true);
    expect(
      TurnStreamEvent.safeParse({ event: 'ended', data: { durationSec: -1, turnCount: 1 } })
        .success,
    ).toBe(false);
  });

  it('accepts a host turn request with or without the voice flag,', () => {
    expect(HostTurnRequest.safeParse({}).success).toBe(true);
    expect(HostTurnRequest.safeParse({ voice: false }).success).toBe(true);
    expect(HostTurnRequest.safeParse({ voice: 'yes' }).success).toBe(false);
  });
});
