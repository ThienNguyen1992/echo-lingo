import { randomUUID } from 'node:crypto';

import { USER_ID_HEADER, WeaknessProfile } from '@echo-lingo/contracts';
import type { MistakeCategory } from '@echo-lingo/contracts';
import { Logger } from '@nestjs/common';
import request from 'supertest';

import type { FakeHistoryEntry } from '../src/weaknesses/fake-weakness-history.repository';

import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T008 (feature 014): GET /weaknesses over HTTP: shape, empty state, owner only (FR-024, SC-007).

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

function sessions(userId: string, count: number, category: MistakeCategory): FakeHistoryEntry[] {
  return Array.from({ length: count }, (_, i) => ({
    userId,
    sessionId: randomUUID(),
    status: 'ended' as const,
    reportStatus: 'ready' as const,
    startedAt: daysAgo(i + 1),
    corrections: [
      {
        original: `I go yesterday (${i})`,
        corrected: `I went yesterday (${i})`,
        explanationVi: 'Dùng quá khứ đơn.',
        type: 'grammar' as const,
        category,
      },
    ],
  }));
}

describe('GET /weaknesses', () => {
  let t: TestApp;
  const alice = randomUUID();
  const bob = randomUUID();

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
  });

  const get = (owner?: string) => {
    const req = request(t.app.getHttpServer()).get('/weaknesses');
    return owner ? req.set({ [USER_ID_HEADER]: owner }) : req;
  };

  it('returns the list with the contract shape and no-store', async () => {
    t.weaknessHistory.replace(sessions(alice, 4, 'tense'));
    const res = await get(alice).expect(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const body = WeaknessProfile.parse(res.body);
    expect(body.status).toBe('ok');
    expect(body.weaknesses[0]).toMatchObject({
      key: 'cat:tense',
      nameVi: 'Thì của động từ',
      sessionCount: 4,
      historySize: 4,
    });
    expect(body.weaknesses[0]?.examples[0]?.said).toMatch(/^I go yesterday/);
  });

  it('answers the empty state for two finished sessions', async () => {
    t.weaknessHistory.replace(sessions(alice, 2, 'tense'));
    const body = WeaknessProfile.parse((await get(alice).expect(200)).body);
    expect(body).toMatchObject({ status: 'not_enough', needed: 1, weaknesses: [] });
  });

  it('shows each learner only their own weaknesses', async () => {
    t.weaknessHistory.replace([...sessions(alice, 4, 'tense'), ...sessions(bob, 4, 'article')]);
    const a = WeaknessProfile.parse((await get(alice).expect(200)).body);
    const b = WeaknessProfile.parse((await get(bob).expect(200)).body);
    expect(a.weaknesses.map((w) => w.key)).toEqual(['cat:tense']);
    expect(b.weaknesses.map((w) => w.key)).toEqual(['cat:article']);
  });

  it('refuses a request without a learner', async () => {
    await get().expect(401);
  });

  it('writes counts only to the log, never a learner sentence (FR-028)', async () => {
    const spy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    try {
      t.weaknessHistory.replace(sessions(alice, 4, 'tense'));
      await get(alice).expect(200);
      const lines = spy.mock.calls.map((call) => JSON.stringify(call));
      expect(lines.join('\n')).toContain('weaknesses=1');
      expect(lines.join('\n')).not.toContain('I go yesterday');
    } finally {
      spy.mockRestore();
    }
  });
});
