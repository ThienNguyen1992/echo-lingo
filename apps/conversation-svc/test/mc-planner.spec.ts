import { MC_STAGES } from '@echo-lingo/contracts';
import type { McStage } from '@echo-lingo/contracts';

import { toSessionPlan } from '../src/mc/mc-planner';
import type { PlanSnapshot } from '../src/mc/plan-math';
import { endsAt, wrapUpAt } from '../src/mc/plan-math';
import { hostTurnDue, settleOnTurn } from '../src/mc/session-state-machine';
import type { SessionRecord } from '../src/persistence/records';

// T006/T007 (feature 009): the stage rules of research R1/R2, table-driven, with times in seconds
// from the start of a 5-minute session (wrap-up begins at 240 s, the end is 300 s).

const START = new Date('2026-12-20T10:00:00.000Z');
const at = (seconds: number) => new Date(START.getTime() + seconds * 1000);

function plan(over: Partial<PlanSnapshot> = {}): PlanSnapshot {
  return {
    lengthMin: 5,
    partnerRole: 'partner',
    stage: 'greeting',
    stageTurns: 0,
    stageStartedAt: START,
    warmupSkipped: false,
    startedAt: START,
    ...over,
  };
}

function record(p: PlanSnapshot, status: 'open' | 'ended' = 'open'): SessionRecord {
  const { startedAt, lengthMin, partnerRole, stage, stageTurns, stageStartedAt, warmupSkipped } = p;
  return {
    id: 's',
    userId: 'u',
    mode: 'free',
    status,
    cefrLevel: 'B1',
    promptVersion: 'free@14',
    startedAt,
    endedAt: null,
    durationSec: null,
    turnCount: 0,
    topicId: null,
    topicSnapshot: null,
    imageTheme: null,
    plan: { lengthMin, partnerRole, stage, stageTurns, stageStartedAt, warmupSkipped },
    weaknessFocus: null,
  };
}

describe('plan times', () => {
  it('ends after the chosen length and keeps the last minute for the wrap-up', () => {
    expect(endsAt(plan())).toEqual(at(300));
    expect(wrapUpAt(plan({ lengthMin: 10 }))).toEqual(at(540));
  });
});

describe('SessionStateMachine.settleOnTurn', () => {
  const cases: [string, Partial<PlanSnapshot>, number, McStage][] = [
    ['the first turn leaves the greeting for the warm-up', {}, 10, 'warmup'],
    [
      'a skipped warm-up goes from the greeting straight to main',
      { warmupSkipped: true },
      10,
      'main',
    ],
    ['the warm-up stays after one reply', { stage: 'warmup', stageTurns: 1 }, 60, 'warmup'],
    ['the warm-up ends after two replies', { stage: 'warmup', stageTurns: 2 }, 60, 'main'],
    [
      'a warm-up that was skipped ends at once',
      { stage: 'warmup', warmupSkipped: true },
      30,
      'main',
    ],
    [
      'time up in the warm-up goes to feedback',
      { stage: 'warmup', stageTurns: 1 },
      245,
      'feedback',
    ],
    ['main stays while there is time', { stage: 'main', stageTurns: 7 }, 239, 'main'],
    [
      'main ends when only the last minute is left',
      { stage: 'main', stageTurns: 7 },
      240,
      'feedback',
    ],
    ['a late first turn goes through the warm-up to feedback', {}, 250, 'feedback'],
    ['feedback stays until it was spoken', { stage: 'feedback', stageTurns: 0 }, 250, 'feedback'],
    [
      'a turn after the feedback is the closing',
      { stage: 'feedback', stageTurns: 1 },
      270,
      'closing',
    ],
    ['closing never moves', { stage: 'closing', stageTurns: 3 }, 299, 'closing'],
  ];

  it.each(cases)('%s', (_name, over, seconds, expected) => {
    const settled = settleOnTurn(plan(over), at(seconds));
    expect(settled.stage).toBe(expected);
    expect(settled.changed).toBe(expected !== (over.stage ?? 'greeting'));
  });

  it('never goes back, whatever the clock says', () => {
    for (const stage of MC_STAGES) {
      for (const seconds of [0, 100, 239, 240, 299, 400]) {
        for (const stageTurns of [0, 1, 2, 5]) {
          const settled = settleOnTurn(plan({ stage, stageTurns }), at(seconds));
          expect(MC_STAGES.indexOf(settled.stage)).toBeGreaterThanOrEqual(MC_STAGES.indexOf(stage));
        }
      }
    }
  });
});

describe('SessionStateMachine.hostTurnDue', () => {
  const cases: [string, Partial<PlanSnapshot>, number, string | null][] = [
    ['nothing is due in the greeting', {}, 280, null],
    ['nothing is due in the main stage before the last minute', { stage: 'main' }, 239, null],
    [
      'the feedback is due in the main stage in the last minute',
      { stage: 'main' },
      240,
      'feedback',
    ],
    ['the feedback is due in the warm-up in the last minute', { stage: 'warmup' }, 245, 'feedback'],
    [
      'nothing is due while the feedback is not spoken',
      { stage: 'feedback', stageTurns: 0 },
      260,
      null,
    ],
    [
      'the closing is due after the feedback was spoken',
      { stage: 'feedback', stageTurns: 1 },
      260,
      'closing',
    ],
    ['nothing is due in the closing', { stage: 'closing', stageTurns: 1 }, 290, null],
  ];

  it.each(cases)('%s', (_name, over, seconds, expected) => {
    expect(hostTurnDue(plan(over), at(seconds))).toBe(expected);
  });
});

describe('toSessionPlan', () => {
  it('gives the page the stored stage, the deadline and the due host turn', () => {
    const view = toSessionPlan(record(plan({ stage: 'main', stageTurns: 4 })), at(250));
    expect(view).toMatchObject({
      lengthMin: 5,
      role: 'partner',
      stage: 'main',
      stageIndex: 2,
      stageTurns: 4,
      endsAt: at(300).toISOString(),
      startedAt: START.toISOString(),
      warmupSkipped: false,
      hostTurnDue: 'feedback',
      practice: null,
    });
  });

  it('has no plan for a session from before the feature', () => {
    const old = { ...record(plan()), plan: null };
    expect(toSessionPlan(old, at(10))).toBeNull();
  });

  it('has no host turn due once the session ended', () => {
    const ended = record(plan({ stage: 'main' }), 'ended');
    expect(toSessionPlan(ended, at(280))?.hostTurnDue).toBeNull();
  });
});
