// T020 (feature 009): the labels, the five steps of the bar and when the skip button shows.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  canSkipWarmup,
  currentStepText,
  localHostTurnDue,
  ROLE_LABELS,
  STAGE_LABELS,
  stageSteps,
} from './stage-copy.ts';

describe('labels', () => {
  it('names the five stages and the three roles in Vietnamese', () => {
    assert.deepEqual(Object.values(STAGE_LABELS), [
      'Chào hỏi',
      'Khởi động',
      'Trò chuyện chính',
      'Nhận xét',
      'Kết thúc',
    ]);
    assert.deepEqual(ROLE_LABELS, {
      partner: 'Bạn trò chuyện',
      tutor: 'Gia sư',
      interviewer: 'Người phỏng vấn',
    });
  });
});

describe('stageSteps', () => {
  const states = (plan) => stageSteps(plan).map((s) => s.state);

  it('marks the stages before the current one done, and the later ones upcoming', () => {
    assert.deepEqual(states({ stageIndex: 0, warmupSkipped: false }), [
      'current',
      'upcoming',
      'upcoming',
      'upcoming',
      'upcoming',
    ]);
    assert.deepEqual(states({ stageIndex: 3, warmupSkipped: false }), [
      'done',
      'done',
      'done',
      'current',
      'upcoming',
    ]);
  });

  it('marks a skipped warm-up as skipped once the session is at or past it', () => {
    assert.deepEqual(states({ stageIndex: 2, warmupSkipped: true }), [
      'done',
      'skipped',
      'current',
      'upcoming',
      'upcoming',
    ]);
    assert.equal(states({ stageIndex: 0, warmupSkipped: true })[1], 'skipped');
  });
});

describe('canSkipWarmup', () => {
  it('is offered in the greeting and the warm-up only', () => {
    assert.equal(canSkipWarmup({ stage: 'greeting', warmupSkipped: false }, false), true);
    assert.equal(canSkipWarmup({ stage: 'warmup', warmupSkipped: false }, false), true);
    assert.equal(canSkipWarmup({ stage: 'main', warmupSkipped: false }, false), false);
    assert.equal(canSkipWarmup({ stage: 'feedback', warmupSkipped: false }, false), false);
  });

  it('is not offered when already skipped or the session ended', () => {
    assert.equal(canSkipWarmup({ stage: 'greeting', warmupSkipped: true }, false), false);
    assert.equal(canSkipWarmup({ stage: 'warmup', warmupSkipped: false }, true), false);
  });
});

describe('currentStepText', () => {
  it('says which of the five steps it is', () => {
    assert.equal(
      currentStepText({ stage: 'main', stageIndex: 2 }),
      'Bước 3 trên 5: Trò chuyện chính',
    );
  });
});

describe('localHostTurnDue', () => {
  const endsAt = '2026-12-21T10:10:00.000Z';
  const at = (iso) => Date.parse(iso);

  it('keeps what the service said', () => {
    assert.equal(
      localHostTurnDue({ stage: 'feedback', hostTurnDue: 'closing', endsAt }, 60, 0, 0),
      'closing',
    );
  });

  it('says the feedback is due once the last minute starts, by the service clock', () => {
    const plan = { stage: 'main', hostTurnDue: null, endsAt };
    assert.equal(localHostTurnDue(plan, 60, 0, at('2026-12-21T10:08:59.000Z')), null);
    assert.equal(localHostTurnDue(plan, 60, 0, at('2026-12-21T10:09:00.000Z')), 'feedback');
    // A page clock 10 s behind: the service clock reaches the last minute 10 s earlier.
    assert.equal(localHostTurnDue(plan, 60, 10_000, at('2026-12-21T10:08:50.000Z')), 'feedback');
  });

  it('has nothing due in the greeting, or once the feedback was given', () => {
    const late = at('2026-12-21T10:09:30.000Z');
    assert.equal(
      localHostTurnDue({ stage: 'greeting', hostTurnDue: null, endsAt }, 60, 0, late),
      null,
    );
    assert.equal(
      localHostTurnDue({ stage: 'feedback', hostTurnDue: null, endsAt }, 60, 0, late),
      null,
    );
  });
});
