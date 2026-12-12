import { ERROR_CODES, TOPIC_PAGE_SIZE, TopicListQuery, Uuid } from '@echo-lingo/contracts';
import type { Topic, TopicPage } from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { Injectable } from '@nestjs/common';

import type { TopicRecord } from '../persistence/records';

import { toCard, toTopic } from './topic-view';
import { TopicRepository } from './topic.repository';

/** Reading topics (contracts/topics-api.md "REST"). Writing own topics comes with US3 and US4. */
@Injectable()
export class TopicsService {
  constructor(private readonly topics: TopicRepository) {}

  /** The library, filtered and paged, 24 per page, by title (FR-004, FR-005). */
  async listLibrary(query: TopicListQuery): Promise<TopicPage> {
    const { items, total } = await this.topics.listLibrary(
      { level: query.level, category: query.category, q: query.q || undefined },
      { skip: (query.page - 1) * TOPIC_PAGE_SIZE, take: TOPIC_PAGE_SIZE },
    );
    return { items: items.map(toCard), page: query.page, pageSize: TOPIC_PAGE_SIZE, total };
  }

  async get(userId: string, id: string): Promise<Topic> {
    return toTopic(await this.requireVisible(userId, id));
  }

  /** A library topic or the learner's own; a missing, foreign or malformed id is the same 404. */
  async requireVisible(userId: string, id: string): Promise<TopicRecord> {
    const topic = Uuid.safeParse(id).success ? await this.topics.findVisible(id, userId) : null;
    if (!topic) throw new ApiException(404, ERROR_CODES.NOT_FOUND, 'Topic not found');
    return topic;
  }
}
