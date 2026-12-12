import { ERROR_CODES, TOPIC_PAGE_SIZE, TopicListQuery, Uuid } from '@echo-lingo/contracts';
import type {
  CreateTopicDraftRequest,
  CreateTopicRequest,
  Topic,
  TopicDraft,
  TopicPage,
} from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { Injectable } from '@nestjs/common';

import type { TopicRecord } from '../persistence/records';

import { DraftFingerprint } from './draft-fingerprint';
import { GenerationLimit } from './generation-limit';
import { TopicGenerator } from './topic-generator';
import { toCard, toTopic } from './topic-view';
import { TopicRepository } from './topic.repository';

function matchesLibraryCopy(source: TopicRecord | null, body: CreateTopicRequest): boolean {
  if (source?.kind !== 'library') return false;
  return (
    source.title === body.title &&
    source.summaryVi === body.summaryVi &&
    source.category === body.category &&
    source.level === body.level &&
    JSON.stringify(source.scenario) === JSON.stringify(body.scenario) &&
    JSON.stringify(source.targetWords) === JSON.stringify(body.targetWords)
  );
}

/** Reading library topics and creating own topics (contracts/topics-api.md "REST"). */
@Injectable()
export class TopicsService {
  constructor(
    private readonly topics: TopicRepository,
    private readonly generator: TopicGenerator,
    private readonly fingerprint: DraftFingerprint,
    private readonly limit: GenerationLimit,
  ) {}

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

  /** Generates a signed own-topic draft without saving it (FR-016, FR-018, FR-023). */
  async generateDraft(userId: string, body: CreateTopicDraftRequest): Promise<TopicDraft> {
    await this.limit.consume(userId);
    const draft = await this.generator.generate(body.request, body.level);
    return { ...draft, fingerprint: this.fingerprint.sign(draft) };
  }

  /** Saves an own topic; reviews edits unless signed by fingerprint or unedited library copy. */
  async createOwn(userId: string, body: CreateTopicRequest): Promise<Topic> {
    const skipReview = await this.canSkipReview(userId, body);
    if (!skipReview) {
      await this.generator.review(body);
    }
    const created = await this.topics.createOwn(userId, {
      title: body.title,
      summaryVi: body.summaryVi,
      category: body.category,
      level: body.level,
      scenario: body.scenario,
      targetWords: body.targetWords,
      request: body.request ?? null,
    });
    return toTopic(created);
  }

  private async canSkipReview(userId: string, body: CreateTopicRequest): Promise<boolean> {
    if (this.fingerprint.verify(body, body.fingerprint)) return true;
    if (!body.copiedFrom) return false;
    const source = await this.topics.findVisible(body.copiedFrom, userId);
    return matchesLibraryCopy(source, body);
  }

  /** A library topic or the learner's own; a missing, foreign or malformed id is the same 404. */
  async requireVisible(userId: string, id: string): Promise<TopicRecord> {
    const topic = Uuid.safeParse(id).success ? await this.topics.findVisible(id, userId) : null;
    if (!topic) throw new ApiException(404, ERROR_CODES.NOT_FOUND, 'Topic not found');
    return topic;
  }
}
