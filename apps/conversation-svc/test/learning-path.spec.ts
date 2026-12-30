import type { LearningGoal, TopicCategory, TopicLevel } from '@echo-lingo/contracts';

import type { TopicRecord } from '../src/persistence/records';
import { buildLearningPath } from '../src/topics/learning-path';

const topic = (id: string, level: TopicLevel, category: TopicCategory) =>
  ({
    id,
    kind: 'library',
    title: id,
    summaryVi: '',
    category,
    level,
    targetWords: [],
    createdAt: new Date(0),
  }) as unknown as TopicRecord;

const LIBRARY = [
  topic('a-hotel', 'B1', 'situations'),
  topic('b-luggage', 'B1', 'travel'),
  topic('c-trip', 'B1', 'travel'),
  topic('d-meeting', 'B1', 'work_study'),
  topic('e-flight', 'B2', 'travel'),
  topic('f-packing', 'A1', 'travel'),
];
const path = (done: string[], goals: LearningGoal[] = ['travel'], cefrLevel = 'B1' as const) =>
  buildLearningPath({ cefrLevel, goals }, LIBRARY, new Set(done), 2);
const ids = (p: ReturnType<typeof path>) => p.next.map(({ id }) => id);

describe('buildLearningPath', () => {
  it('starts at the learner level with the topics closest to the goal', () => {
    const p = path([]);
    expect(p).toMatchObject({ startLevel: 'B1', level: 'B1', done: 0, total: 3 });
    expect(ids(p)).toEqual(['b-luggage', 'c-trip', 'a-hotel']);
  });

  it('leaves out what was practised and counts it', () => {
    const p = path(['b-luggage', 'f-packing']);
    expect(p).toMatchObject({ level: 'B1', done: 1, total: 3 });
    expect(ids(p)).toEqual(['c-trip', 'a-hotel']);
  });

  it('moves up a level when the level is finished', () => {
    const p = path(['a-hotel', 'b-luggage', 'c-trip']);
    expect(p).toMatchObject({ startLevel: 'B1', level: 'B2', done: 0, total: 1 });
    expect(ids(p)).toEqual(['e-flight']);
  });

  it('shows every level up to C1 and the pace of the week', () => {
    const p = path(['a-hotel', 'b-luggage', 'c-trip']);
    expect(p.levels).toEqual([
      { level: 'B1', done: 3, total: 3 },
      { level: 'B2', done: 0, total: 1 },
      { level: 'C1', done: 0, total: 0 },
    ]);
    expect(p.thisWeek).toBe(2);
  });

  it('has nothing left when everything up to C1 is done', () => {
    expect(ids(path(['a-hotel', 'b-luggage', 'c-trip', 'e-flight']))).toEqual([]);
  });

  it('mixes several goals, and falls back to everyday talk without a goal', () => {
    expect(ids(path([], ['travel', 'job_interview']))).toEqual([
      'b-luggage',
      'c-trip',
      'd-meeting',
    ]);
    expect(path([], [])).toMatchObject({ goals: ['everyday_conversation'], total: 1 });
  });
});
