import {
  DocumentTopicDraft,
  LearningPath,
  SessionDetail,
  Topic,
  TopicDraft,
  TopicPage,
} from '@echo-lingo/contracts';
import type {
  CreateTopicDraftRequest,
  CreateTopicRequest,
  TopicCategory,
  TopicLevel,
} from '@echo-lingo/contracts';
import { z } from 'zod';

import { apiAuthed, apiPatch } from '@/lib/api-client';
import { currentSessionLength } from '@/lib/mc/session-length';
import { markOpenerToSpeak } from '@/lib/voice/replay';

export interface LibraryFilter {
  level: TopicLevel | '';
  category: TopicCategory | '';
  q: string;
  page: number;
}

/** `GET /api/topics`: the library, filtered (FR-004, FR-005). */
export function fetchLibrary(filter: LibraryFilter): Promise<TopicPage> {
  const params = new URLSearchParams();
  if (filter.level) params.set('level', filter.level);
  if (filter.category) params.set('category', filter.category);
  if (filter.q.trim()) params.set('q', filter.q.trim());
  if (filter.page > 1) params.set('page', String(filter.page));
  const query = params.toString();
  return apiAuthed(`/api/topics${query ? `?${query}` : ''}`, TopicPage);
}

export const learningPathKey = ['topics', 'path'] as const;

/** `GET /api/topics/path`: the next topics for the learner's goals. */
export function fetchLearningPath(): Promise<LearningPath> {
  return apiAuthed('/api/topics/path', LearningPath);
}

/** `GET /api/topics/:id`. */
export function fetchTopic(id: string): Promise<Topic> {
  return apiAuthed(`/api/topics/${id}`, Topic);
}

/** `POST /api/topics/drafts`: turns a learner idea into an editable draft without saving. */
export function createTopicDraft(body: CreateTopicDraftRequest): Promise<TopicDraft> {
  return apiAuthed('/api/topics/drafts', TopicDraft, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  });
}

/** `POST /api/topics/drafts/from-document`: multipart upload read in memory only. */
export function createTopicDraftFromDocument({
  request,
  level,
  file,
}: {
  request: string;
  level: TopicLevel;
  file: File;
}): Promise<DocumentTopicDraft> {
  const form = new FormData();
  form.append('request', request);
  form.append('level', level);
  form.append('document', file, file.name);
  return apiAuthed('/api/topics/drafts/from-document', DocumentTopicDraft, {
    method: 'POST',
    body: form,
  });
}

/** Removes display-only `document` metadata before saving via strict `CreateTopicRequest`. */
export function withoutDocumentNote(draft: TopicDraft | DocumentTopicDraft): TopicDraft {
  if (!('document' in draft)) return draft;
  const { document: dropped, ...saveable } = draft;
  void dropped;
  return saveable;
}

/** `POST /api/topics`: saves an own topic (reviewed if edited). */
export function createTopic(body: CreateTopicRequest): Promise<Topic> {
  return apiAuthed('/api/topics', Topic, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  });
}

/** `GET /api/topics/mine`: the learner's own topics, newest first. */
export function fetchMyTopics(page = 1): Promise<TopicPage> {
  const query = page > 1 ? `?page=${page}` : '';
  return apiAuthed(`/api/topics/mine${query}`, TopicPage);
}

/** `PATCH /api/topics/:id`: replaces an own topic's fields. */
export function updateTopic(id: string, body: CreateTopicRequest): Promise<Topic> {
  return apiPatch(`/api/topics/${id}`, body, Topic);
}

/** `DELETE /api/topics/:id`: deletes an own topic (204 No Content). */
export async function deleteTopic(id: string): Promise<void> {
  await apiAuthed(`/api/topics/${id}`, z.undefined(), { method: 'DELETE' });
}

/**
 * `POST /api/sessions` for a topic; the partner's opener is spoken when the room opens (FR-010).
 * `mode` is `topic` for the library and `custom` for the learner's own topics.
 */
export async function startTopic(topic: Pick<Topic, 'id' | 'kind'>): Promise<SessionDetail> {
  const session = await apiAuthed('/api/sessions', SessionDetail, {
    method: 'POST',
    body: JSON.stringify({
      mode: topic.kind === 'library' ? 'topic' : 'custom',
      topicId: topic.id,
      lengthMin: currentSessionLength(),
    }),
    headers: { 'content-type': 'application/json' },
  });
  markOpenerToSpeak(session.id);
  return session;
}
