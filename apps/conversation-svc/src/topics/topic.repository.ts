import type { TargetWord, TopicCategory, TopicLevel, TopicScenario } from '@echo-lingo/contracts';

import type { TopicRecord } from '../persistence/records';

/** The fields a learner can change on an own topic (data-model.md topics). */
export interface TopicContent {
  title: string;
  summaryVi: string;
  category: TopicCategory;
  level: TopicLevel;
  scenario: TopicScenario;
  targetWords: TargetWord[];
}

/** A ready-made topic as read from its preset file (seed key `slug`, `contentHash` of the file). */
export interface LibraryTopicInput extends TopicContent {
  slug: string;
  contentHash: string;
}

/** A new own topic; `request` is what the learner typed (null for a copy of a library topic). */
export interface NewOwnTopic extends TopicContent {
  request: string | null;
}

/** Library filters of `GET /topics` (topics-api.md). */
export interface LibraryFilter {
  level?: TopicLevel;
  category?: TopicCategory;
  /** Title contains this text, case ignored. */
  q?: string;
}

export interface TopicPageRequest {
  skip: number;
  take: number;
}

export interface TopicList {
  items: TopicRecord[];
  total: number;
}

/** What seeding one preset did. */
export type UpsertOutcome = 'created' | 'updated' | 'unchanged';

/**
 * Repository pattern for data-model.md topics. Own topics are always read through their owner's
 * id: another learner's topic is simply not found (FR-022).
 */
export abstract class TopicRepository {
  /** Library topics only, by title. */
  abstract listLibrary(filter: LibraryFilter, page: TopicPageRequest): Promise<TopicList>;
  /** A library topic, or an own topic of `userId`; null otherwise. */
  abstract findVisible(id: string, userId: string): Promise<TopicRecord | null>;
  /** The learner's own topics, newest first. */
  abstract listOwn(userId: string, page: TopicPageRequest): Promise<TopicList>;
  abstract createOwn(userId: string, topic: NewOwnTopic): Promise<TopicRecord>;
  /** Replaces the content of an own topic; null when the learner has no such topic. */
  abstract updateOwn(
    id: string,
    userId: string,
    content: TopicContent,
  ): Promise<TopicRecord | null>;
  /** Deletes an own topic; false when the learner has no such topic. */
  abstract deleteOwn(id: string, userId: string): Promise<boolean>;
  /** Inserts or updates a library topic by `slug`; a row with the same `contentHash` is skipped. */
  abstract upsertLibrary(topic: LibraryTopicInput): Promise<UpsertOutcome>;
}
