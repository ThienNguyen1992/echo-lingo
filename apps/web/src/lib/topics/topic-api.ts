import { SessionDetail, Topic, TopicDraft, TopicPage } from '@echo-lingo/contracts';
import type {
  CreateTopicDraftRequest,
  CreateTopicRequest,
  TopicCategory,
  TopicLevel,
} from '@echo-lingo/contracts';

import { apiAuthed } from '@/lib/api-client';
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

/** `POST /api/topics`: saves an own topic (reviewed if edited). */
export function createTopic(body: CreateTopicRequest): Promise<Topic> {
  return apiAuthed('/api/topics', Topic, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  });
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
    }),
    headers: { 'content-type': 'application/json' },
  });
  markOpenerToSpeak(session.id);
  return session;
}
