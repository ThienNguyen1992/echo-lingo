import { randomUUID } from 'node:crypto';

import {
  createEnvelope,
  ReadySessionReport,
  ROUTING_KEYS,
  SessionDetail,
  USER_ID_HEADER,
} from '@echo-lingo/contracts';
import type { MistakeCategory, MistakeKind } from '@echo-lingo/contracts';
import request from 'supertest';

import { StructuredLlm } from '../src/llm/structured-llm';
import { ReportWorker } from '../src/reports/report.worker';
import { weaknessPracticeReport } from '../src/reports/weakness-practice-report';
import type { FakeHistoryEntry } from '../src/weaknesses/fake-weakness-history.repository';

import { VideoTurns } from './support/video-turns';

// T023 (feature 014, US3): what a practice did for the weak points it was made for (FR-021, FR-022).

const of = (category: MistakeCategory, type: MistakeKind = 'grammar') => ({ category, type });
const earlier = (...sessions: MistakeCategory[][]) =>
  sessions.map((categories) => ({ corrections: categories.map((c) => of(c)) }));

describe('weaknessPracticeReport', () => {
  it('counts each focus in its order and shows zero as zero', () => {
    const report = weaknessPracticeReport(
      ['tense', 'article'],
      [of('article'), of('article'), of('pronoun')],
      [],
    );
    expect(report.items).toEqual([
      { key: 'tense', nameVi: 'Thì của động từ', count: 0 },
      { key: 'article', nameVi: 'Mạo từ (a, an, the)', count: 2 },
    ]);
  });

  it('counts pronunciation by the type of the correction, whatever its category', () => {
    const corrections = [of('other', 'pronunciation'), of('other', 'wording')];
    expect(weaknessPracticeReport(['pronunciation'], corrections, []).items[0]?.count).toBe(1);
  });

  it('is improved only below the average of the earlier sessions', () => {
    // 4 tense mistakes over 3 sessions: an average of 1.33.
    const history = earlier(['tense', 'tense'], ['tense', 'tense'], []);
    const improvedWith = (count: number) =>
      weaknessPracticeReport(
        ['tense'],
        Array<ReturnType<typeof of>>(count).fill(of('tense')),
        history,
      ).improved;
    expect(improvedWith(0)).toEqual(['tense']);
    expect(improvedWith(1)).toEqual(['tense']);
    expect(improvedWith(2)).toEqual([]);
  });

  it('calls nothing improved at the same average or without earlier sessions', () => {
    expect(weaknessPracticeReport(['tense'], [of('tense')], earlier(['tense'])).improved).toEqual(
      [],
    );
    expect(weaknessPracticeReport(['tense'], [], []).improved).toEqual([]);
  });
});

describe('GET /sessions/:id/report of a practice session', () => {
  const v = new VideoTurns();
  beforeAll(() => v.start());
  afterAll(() => v.stop());

  const http = () => request(v.t.app.getHttpServer());
  const reportOf = async (id: string) =>
    ReadySessionReport.parse(
      (await http().get(`/sessions/${id}/report`).set(USER_ID_HEADER, v.userId).expect(200)).body,
    );

  /** One finished session `hoursAgo` with `count` mistakes of each category. */
  function past(hoursAgo: number, count: number, categories: MistakeCategory[]): FakeHistoryEntry {
    return {
      userId: v.userId,
      sessionId: randomUUID(),
      status: 'ended',
      reportStatus: 'ready',
      startedAt: new Date(v.t.clock.now().getTime() - hoursAgo * 3_600_000),
      corrections: categories.flatMap((category) =>
        Array.from({ length: count }, () => ({
          original: 'I go to the park yesterday.',
          corrected: 'I went to the park yesterday.',
          explanationVi: 'Dùng quá khứ đơn.',
          type: 'grammar' as const,
          category,
        })),
      ),
    };
  }

  async function finish(id: string, lines: string[]) {
    for (const line of lines) await v.turn(id, line);
    await http().post(`/sessions/${id}/end`).set(USER_ID_HEADER, v.userId).expect(200);
    await v.t.app.get(ReportWorker).onSessionEnded(
      createEnvelope(ROUTING_KEYS.SESSION_ENDED, {
        userId: v.userId,
        sessionId: id,
        mode: 'custom',
        durationSec: 40,
        turnCount: lines.length,
      }),
    );
  }

  const LINES = [
    'Yesterday I go to the supermarket.',
    'I bought fresh apples and bananas.',
    'We cooked a delicious dinner together.',
  ];

  async function startPractice(): Promise<string> {
    const res = await http()
      .post('/weaknesses/practice')
      .set(USER_ID_HEADER, v.userId)
      .send({})
      .expect(201);
    return SessionDetail.parse(res.body).id;
  }

  it('shows its weak points from the stored corrections, without a new model call', async () => {
    const before = [1, 2, 3].map((hour) => past(hour, 2, ['article', 'tense']));
    v.t.weaknessHistory.replace(before);
    const id = await startPractice();
    // A later, much worse session must not count: only what came before the practice does.
    v.t.weaknessHistory.replace([...before, past(-1, 50, ['article'])]);
    await finish(id, LINES);

    const model = jest.spyOn(v.t.app.get(StructuredLlm), 'generateObject');
    const report = await reportOf(id);
    expect(model).not.toHaveBeenCalled();
    model.mockRestore();
    // The fake analysis finds one tense mistake and no article mistake.
    expect(report.weaknessPractice).toEqual({
      items: [
        { key: 'article', nameVi: 'Mạo từ (a, an, the)', count: 0 },
        { key: 'tense', nameVi: 'Thì của động từ', count: 1 },
      ],
      improved: ['article', 'tense'],
    });
    // FR-021: the topic is an own topic, so feature 010 judges its goals as for any other.
    expect(report.goalResults).toHaveLength(2);
  });

  it('gives a normal session no block', async () => {
    const id = await v.session();
    await finish(id, LINES);
    expect(await reportOf(id)).not.toHaveProperty('weaknessPractice');
  });

  it('gives a short practice no block: its corrections were never analysed', async () => {
    v.t.weaknessHistory.replace([1, 2, 3].map((hour) => past(hour, 1, ['tense'])));
    v.t.clock.advance(120);
    const id = await startPractice();
    await finish(id, LINES.slice(0, 1));
    const report = await reportOf(id);
    expect(report.status).toBe('short');
    expect(report).not.toHaveProperty('weaknessPractice');
  });
});
