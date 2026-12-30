import {
  CreateTopicDraftFromDocumentFields,
  DOCUMENT_ERROR_CODES,
  DOCUMENT_FILE_NAME_MAX,
  DOCUMENT_LIMITS,
  ERROR_CODES,
  TOPIC_PAGE_SIZE,
  TopicListQuery,
  Uuid,
} from '@echo-lingo/contracts';
import type {
  CreateTopicDraftRequest,
  CreateTopicRequest,
  DocumentTopicDraft,
  LearningPath,
  Topic,
  TopicDraft,
  TopicPage,
} from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { Injectable } from '@nestjs/common';

import { DocumentReadError } from '../documents/document-text-extractor';
import { DocumentTextReader } from '../documents/document-text.reader';
import { LearnerProfileClient } from '../learners/learner-profile.client';
import { LLM_ERROR_MESSAGES } from '../llm/llm-error-code';
import type { TopicRecord } from '../persistence/records';
import { SessionRepository } from '../persistence/session.repository';

import { DraftFingerprint } from './draft-fingerprint';
import { GenerationLimit } from './generation-limit';
import { buildLearningPath } from './learning-path';
import { TopicGenerator } from './topic-generator';
import { toCard, toTopic } from './topic-view';
import { TopicRepository } from './topic.repository';
import type { TopicContent } from './topic.repository';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** JSON text with object keys sorted, so equal content compares equal whatever the key order. */
function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v !== null && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}

function matchesTopicContent(source: TopicRecord, body: CreateTopicRequest): boolean {
  return (
    source.title === body.title &&
    source.summaryVi === body.summaryVi &&
    source.category === body.category &&
    source.level === body.level &&
    // Key-order independent: PostgreSQL JSONB returns object keys in its own order.
    canonicalJson(source.scenario) === canonicalJson(body.scenario) &&
    canonicalJson(source.targetWords) === canonicalJson(body.targetWords)
  );
}

function contentOf(body: CreateTopicRequest): TopicContent {
  return {
    title: body.title,
    summaryVi: body.summaryVi,
    category: body.category,
    level: body.level,
    scenario: body.scenario,
    targetWords: body.targetWords,
  };
}

function sanitizeFileName(raw: string): string {
  const cleaned = [...raw]
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code > 0x1f && code !== 0x7f && (code < 0x80 || code > 0x9f);
    })
    .join('')
    .trim()
    .slice(0, DOCUMENT_FILE_NAME_MAX);
  return cleaned.length > 0 ? cleaned : 'document';
}

function mapDocumentReadError(error: unknown): never {
  if (error instanceof DocumentReadError) {
    const code =
      error.kind === 'unsupported'
        ? DOCUMENT_ERROR_CODES.DOCUMENT_UNSUPPORTED
        : DOCUMENT_ERROR_CODES.DOCUMENT_UNREADABLE;
    const status = error.kind === 'unsupported' ? 415 : 422;
    throw new ApiException(status, code, LLM_ERROR_MESSAGES[code]);
  }
  throw error;
}

export interface UploadedDocumentInput {
  buffer: Buffer;
  originalname: string;
  size: number;
}

/** Reading library topics and managing own topics (contracts/topics-api.md "REST"). */
@Injectable()
export class TopicsService {
  constructor(
    private readonly topics: TopicRepository,
    private readonly generator: TopicGenerator,
    private readonly fingerprint: DraftFingerprint,
    private readonly limit: GenerationLimit,
    private readonly reader: DocumentTextReader,
    private readonly learners: LearnerProfileClient,
    private readonly sessions: SessionRepository,
  ) {}

  /** The library, filtered and paged, 24 per page, by title (FR-004, FR-005). */
  async listLibrary(query: TopicListQuery): Promise<TopicPage> {
    const { items, total } = await this.topics.listLibrary(
      { level: query.level, category: query.category, q: query.q || undefined },
      { skip: (query.page - 1) * TOPIC_PAGE_SIZE, take: TOPIC_PAGE_SIZE },
    );
    return { items: items.map(toCard), page: query.page, pageSize: TOPIC_PAGE_SIZE, total };
  }

  /** What to practise next for the learner's goals (home page). */
  async path(userId: string): Promise<LearningPath> {
    const [learner, library, practised, lately] = await Promise.all([
      this.learners.profile(userId),
      // shortcut: reads the whole library (71 topics), page it when it has more than a few hundred.
      this.topics.listLibrary({}, { skip: 0, take: 1000 }),
      this.sessions.practisedTopicIds(userId),
      this.sessions.practisedTopicIds(userId, new Date(Date.now() - WEEK_MS)),
    ]);
    return buildLearningPath(learner, library.items, new Set(practised), new Set(lately).size);
  }

  /** The learner's own topics, newest first, 24 per page (FR-021, FR-022). */
  async listOwn(userId: string, page: number): Promise<TopicPage> {
    const { items, total } = await this.topics.listOwn(userId, {
      skip: (page - 1) * TOPIC_PAGE_SIZE,
      take: TOPIC_PAGE_SIZE,
    });
    return { items: items.map(toCard), page, pageSize: TOPIC_PAGE_SIZE, total };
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

  /**
   * Generates a signed own-topic draft using an uploaded PDF, DOCX or TXT file read in memory
   * (FR-001..FR-011). Order: validate fields → read file → consume daily limit → generate → sign.
   */
  async generateDraftFromDocument(
    userId: string,
    rawFields: unknown,
    file: UploadedDocumentInput | undefined,
  ): Promise<DocumentTopicDraft> {
    const fields = CreateTopicDraftFromDocumentFields.parse(rawFields ?? {});
    if (!file) {
      throw new ApiException(
        400,
        DOCUMENT_ERROR_CODES.DOCUMENT_MISSING,
        LLM_ERROR_MESSAGES.DOCUMENT_MISSING,
      );
    }
    if (file.size > DOCUMENT_LIMITS.maxBytes || file.buffer.length > DOCUMENT_LIMITS.maxBytes) {
      throw new ApiException(
        413,
        DOCUMENT_ERROR_CODES.DOCUMENT_TOO_LARGE,
        LLM_ERROR_MESSAGES.DOCUMENT_TOO_LARGE,
      );
    }
    const extracted = await this.reader.read(file.buffer).catch(mapDocumentReadError);
    await this.limit.consume(userId);
    const draft = await this.generator.generate(fields.request, fields.level, extracted.text);
    return {
      ...draft,
      fingerprint: this.fingerprint.sign(draft),
      document: {
        fileName: sanitizeFileName(file.originalname),
        characters: extracted.characters,
        truncated: extracted.truncated,
      },
    };
  }

  /** Saves an own topic; reviews edits unless signed by fingerprint or unedited library copy. */
  async createOwn(userId: string, body: CreateTopicRequest): Promise<Topic> {
    const skipReview = await this.canSkipCreateReview(userId, body);
    if (!skipReview) {
      await this.generator.review(body);
    }
    const created = await this.topics.createOwn(userId, {
      ...contentOf(body),
      request: body.request ?? null,
    });
    return toTopic(created);
  }

  /**
   * Saves a topic the server generated itself (feature 014) as an own topic of the learner. No edit
   * review: no client touched the draft. `request` is the server's fixed line, never learner text.
   */
  async saveGenerated(userId: string, draft: TopicContent, request: string): Promise<Topic> {
    return toTopic(await this.topics.createOwn(userId, { ...draft, request }));
  }

  /** Replaces an own topic; reviews if content changed (FR-021, FR-022). */
  async updateOwn(userId: string, id: string, body: CreateTopicRequest): Promise<Topic> {
    const existing = Uuid.safeParse(id).success ? await this.topics.findVisible(id, userId) : null;
    if (!existing || existing.kind !== 'own' || existing.ownerId !== userId) {
      throw new ApiException(404, ERROR_CODES.NOT_FOUND, 'Topic not found');
    }
    const skipReview =
      this.fingerprint.verify(body, body.fingerprint) || matchesTopicContent(existing, body);
    if (!skipReview) {
      await this.generator.review(body);
    }
    const updated = await this.topics.updateOwn(id, userId, contentOf(body));
    if (!updated) throw new ApiException(404, ERROR_CODES.NOT_FOUND, 'Topic not found');
    return toTopic(updated);
  }

  /** Hard-deletes an own topic; library or foreign topics answer the same 404 (FR-021, FR-022). */
  async deleteOwn(userId: string, id: string): Promise<void> {
    const deleted = Uuid.safeParse(id).success ? await this.topics.deleteOwn(id, userId) : false;
    if (!deleted) throw new ApiException(404, ERROR_CODES.NOT_FOUND, 'Topic not found');
  }

  private async canSkipCreateReview(userId: string, body: CreateTopicRequest): Promise<boolean> {
    if (body.copiedFrom) {
      const source = Uuid.safeParse(body.copiedFrom).success
        ? await this.topics.findVisible(body.copiedFrom, userId)
        : null;
      if (!source) throw new ApiException(404, ERROR_CODES.NOT_FOUND, 'Topic not found');
      if (source.kind !== 'library') {
        throw new ApiException(
          400,
          ERROR_CODES.VALIDATION_FAILED,
          'Only library topics can be copied',
        );
      }
      return matchesTopicContent(source, body);
    }
    return this.fingerprint.verify(body, body.fingerprint);
  }

  /** A library topic or the learner's own; a missing, foreign or malformed id is the same 404. */
  async requireVisible(userId: string, id: string): Promise<TopicRecord> {
    const topic = Uuid.safeParse(id).success ? await this.topics.findVisible(id, userId) : null;
    if (!topic) throw new ApiException(404, ERROR_CODES.NOT_FOUND, 'Topic not found');
    return topic;
  }
}
