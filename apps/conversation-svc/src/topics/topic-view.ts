import type { Topic, TopicCard, TopicSnapshot } from '@echo-lingo/contracts';

import type { TopicRecord } from '../persistence/records';

/** Stored rows → the shapes of contracts/topics-api.md (dates as ISO strings). */

export function toCard(record: TopicRecord): TopicCard {
  return {
    id: record.id,
    kind: record.kind,
    title: record.title,
    summaryVi: record.summaryVi,
    category: record.category,
    level: record.level,
    targetWordCount: record.targetWords.length,
    createdAt: record.createdAt.toISOString(),
  };
}

/** `request` (what the learner typed) is only shown for own topics; library rows have none. */
export function toTopic(record: TopicRecord): Topic {
  return {
    ...toCard(record),
    scenario: record.scenario,
    targetWords: record.targetWords,
    request: record.kind === 'own' ? record.request : null,
  };
}

/** The topic as a conversation starts it (data-model.md sessions.topic_snapshot). */
export function toSnapshot(record: TopicRecord): TopicSnapshot {
  return {
    title: record.title,
    summaryVi: record.summaryVi,
    category: record.category,
    level: record.level,
    kind: record.kind,
    scenario: record.scenario,
    targetWords: record.targetWords,
  };
}
