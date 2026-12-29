import { LEARNING_PATH_SIZE, TOPIC_LEVELS, topicLevelOf } from '@echo-lingo/contracts';
import type { CefrLevel, LearningGoal, LearningPath, TopicCategory } from '@echo-lingo/contracts';

import type { TopicRecord } from '../persistence/records';

import { toCard } from './topic-view';

/** Which parts of the library serve a goal, the closest first. */
const GOAL_CATEGORIES: Record<LearningGoal, readonly TopicCategory[]> = {
  everyday_conversation: ['everyday', 'situations', 'culture', 'health'],
  travel: ['travel', 'situations', 'culture'],
  job_interview: ['work_study', 'technology'],
  work_communication: ['work_study', 'technology', 'situations'],
  ielts_speaking: ['work_study', 'society', 'culture', 'technology'],
  study_abroad: ['work_study', 'situations', 'travel', 'society'],
};

/**
 * The learner's way through the library (long-term personalisation): the topics that serve their goals,
 * from their own level up. The step is the lowest level that still has a topic they have not practised;
 * the profile's level is never changed here. Rules only, no model: it works when the AI does not.
 */
export function buildLearningPath(
  learner: { cefrLevel: CefrLevel; goals: readonly LearningGoal[] },
  library: readonly TopicRecord[],
  practised: ReadonlySet<string>,
  thisWeek: number,
): LearningPath {
  const goals = learner.goals.length > 0 ? learner.goals : (['everyday_conversation'] as const);
  const rank = (topic: TopicRecord) => {
    const ranks = goals.map((goal) => GOAL_CATEGORIES[goal].indexOf(topic.category));
    return Math.min(...ranks.map((at) => (at < 0 ? Infinity : at)));
  };
  const start = topicLevelOf(learner.cefrLevel);
  const levels = TOPIC_LEVELS.slice(TOPIC_LEVELS.indexOf(start));
  const steps = levels.map((level) => {
    const topics = library.filter((topic) => topic.level === level && rank(topic) < Infinity);
    return { level, topics, left: topics.filter((topic) => !practised.has(topic.id)) };
  });
  const step = steps.find(({ left }) => left.length > 0) ?? steps.at(-1);
  if (!step) throw new Error('a learner always has a level');
  return {
    goals: [...goals],
    startLevel: start,
    level: step.level,
    done: step.topics.length - step.left.length,
    total: step.topics.length,
    levels: steps.map(({ level, topics, left }) => ({
      level,
      done: topics.length - left.length,
      total: topics.length,
    })),
    thisWeek,
    next: step.left
      .sort((a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title))
      .slice(0, LEARNING_PATH_SIZE)
      .map(toCard),
  };
}
