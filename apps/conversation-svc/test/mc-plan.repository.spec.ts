import { assertPlanForward } from '../src/persistence/session.repository';

import { InMemoryStore, InMemorySessionRepository } from './support/in-memory-repositories';

// T004 (feature 009): the plan on the session row and the compare-and-set that moves it.

const STARTED = new Date('2026-12-20T10:00:00.000Z');

async function newSession(plan = true) {
  const sessions = new InMemorySessionRepository(new InMemoryStore());
  const session = await sessions.create({
    userId: 'u1',
    mode: 'free',
    cefrLevel: 'B1',
    promptVersion: 'free@14',
    plan: plan
      ? { lengthMin: 10, partnerRole: 'partner', stageStartedAt: STARTED, warmupSkipped: false }
      : null,
  });
  return { sessions, session };
}

describe('session plan persistence', () => {
  it('starts a planned session in the greeting with no replies counted', async () => {
    const { session } = await newSession();
    expect(session.plan).toEqual({
      lengthMin: 10,
      partnerRole: 'partner',
      stage: 'greeting',
      stageTurns: 0,
      stageStartedAt: STARTED,
      warmupSkipped: false,
    });
  });

  it('keeps no plan for a session made without one', async () => {
    const { session } = await newSession(false);
    expect(session.plan).toBeNull();
  });

  it('moves to the next stage and resets the reply count', async () => {
    const { sessions, session } = await newSession();
    const later = new Date(STARTED.getTime() + 5000);
    const moved = await sessions.advancePlan(
      session.id,
      { stage: 'greeting', stageTurns: 0 },
      { stage: 'warmup', stageTurns: 0, stageStartedAt: later },
    );
    expect(moved).toBe(true);
    const read = await sessions.findOwned(session.id, 'u1');
    expect(read?.plan).toMatchObject({ stage: 'warmup', stageTurns: 0, stageStartedAt: later });
  });

  it('counts a reply without changing the stage start', async () => {
    const { sessions, session } = await newSession();
    await sessions.advancePlan(
      session.id,
      { stage: 'greeting', stageTurns: 0 },
      { stage: 'greeting', stageTurns: 1 },
    );
    const read = await sessions.findOwned(session.id, 'u1');
    expect(read?.plan).toMatchObject({ stage: 'greeting', stageTurns: 1, stageStartedAt: STARTED });
  });

  it('refuses the writer that lost the race', async () => {
    const { sessions, session } = await newSession();
    const cursor = { stage: 'greeting', stageTurns: 0 } as const;
    expect(await sessions.advancePlan(session.id, cursor, { stage: 'warmup', stageTurns: 0 })).toBe(
      true,
    );
    expect(await sessions.advancePlan(session.id, cursor, { stage: 'warmup', stageTurns: 0 })).toBe(
      false,
    );
  });

  it('does not touch a session without a plan or an ended one', async () => {
    const plain = await newSession(false);
    expect(
      await plain.sessions.advancePlan(
        plain.session.id,
        { stage: 'greeting', stageTurns: 0 },
        { stage: 'warmup', stageTurns: 0 },
      ),
    ).toBe(false);
    const planned = await newSession();
    await planned.sessions.end(planned.session.id, 'u1', new Date(), () => ({
      eventId: 'e',
      type: 'session.ended',
      envelope: {},
    }));
    expect(
      await planned.sessions.advancePlan(
        planned.session.id,
        { stage: 'greeting', stageTurns: 0 },
        { stage: 'warmup', stageTurns: 0 },
      ),
    ).toBe(false);
  });

  it('can turn the skipped warm-up on', async () => {
    const { sessions, session } = await newSession();
    await sessions.advancePlan(
      session.id,
      { stage: 'greeting', stageTurns: 0 },
      { stage: 'greeting', stageTurns: 0, warmupSkipped: true },
    );
    expect((await sessions.findOwned(session.id, 'u1'))?.plan?.warmupSkipped).toBe(true);
  });

  it('never goes back to an earlier stage', async () => {
    expect(() =>
      assertPlanForward({ stage: 'main', stageTurns: 2 }, { stage: 'warmup', stageTurns: 0 }),
    ).toThrow(/cannot go back/);
    const { sessions, session } = await newSession();
    await expect(
      sessions.advancePlan(
        session.id,
        { stage: 'main', stageTurns: 0 },
        { stage: 'greeting', stageTurns: 0 },
      ),
    ).rejects.toThrow(/cannot go back/);
  });
});
