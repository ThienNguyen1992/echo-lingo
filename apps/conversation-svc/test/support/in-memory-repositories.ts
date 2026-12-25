import { randomUUID } from 'node:crypto';

import { REPORT_RETRY_LIMIT } from '@echo-lingo/contracts';
import type { ImageStoredTheme, ReportFailureKind } from '@echo-lingo/contracts';
import { OutboxRepository } from '@echo-lingo/nest-common/messaging';
import type { OutboxRecord } from '@echo-lingo/nest-common/messaging';

import { MemoryRepository } from '../../src/memory/memory.repository';
import type { FoundMemory, MemoryChange, MemoryRecord } from '../../src/memory/memory.repository';
import { LearnerDataRepository } from '../../src/persistence/learner-data.repository';
import type { ErasedRows } from '../../src/persistence/learner-data.repository';
import {
  MessageImageRepository,
  prepareImages,
} from '../../src/persistence/message-image.repository';
import type { NewMessageImage, SeenImage } from '../../src/persistence/message-image.repository';
import { MessageVideoRepository } from '../../src/persistence/message-video.repository';
import type { NewMessageVideo } from '../../src/persistence/message-video.repository';
import type { NewMessage } from '../../src/persistence/message.repository';
import { MessageRepository } from '../../src/persistence/message.repository';
import { MAX_EARLIER_RULES, MistakeRepository } from '../../src/persistence/mistake.repository';
import type { NewMistake } from '../../src/persistence/mistake.repository';
import type {
  MessageImageRecord,
  MessageRecord,
  MessageVideoRecord,
  MistakeRecord,
  SessionRecord,
  SessionReportRecord,
  TopicRecord,
  WordUseRecord,
  SimilarMistake,
} from '../../src/persistence/records';
import {
  InvalidSessionReport,
  prepareSessionReport,
  SessionReportRepository,
  toEventList,
} from '../../src/persistence/session-report.repository';
import type {
  NewSessionReport,
  RetryOutcome,
} from '../../src/persistence/session-report.repository';
import type {
  EndResult,
  NewOutboxEvent,
  NewSession,
  PlanChange,
  PlanCursor,
  SessionPageRequest,
} from '../../src/persistence/session.repository';
import {
  assertPlanForward,
  durationSec,
  SessionRepository,
} from '../../src/persistence/session.repository';
import { TopicGenerationRepository } from '../../src/topics/topic-generation.repository';
import type { AttemptOutcome } from '../../src/topics/topic-generation.repository';
import { TopicRepository } from '../../src/topics/topic.repository';
import type {
  LibraryFilter,
  LibraryTopicInput,
  NewOwnTopic,
  TopicContent,
  TopicList,
  TopicPageRequest,
  UpsertOutcome,
} from '../../src/topics/topic.repository';
import { WordUseRepository } from '../../src/vocabulary/word-use.repository';
import type { NewWordUse } from '../../src/vocabulary/word-use.repository';

/**
 * In-memory adapters of the repository ports, with the same rules as the database (owner filter,
 * `seq` per session, newest-first paging). Lets the HTTP tests run without PostgreSQL; the Prisma
 * adapters run against a real database in the compose stack (CI docker job).
 */
type StoredMemory = MemoryRecord & {
  userId: string;
  embedding: number[] | null;
  lastUsedAt?: Date;
};

export class InMemoryStore {
  sessions = new Map<string, SessionRecord>();
  messages: MessageRecord[] = [];
  outbox: OutboxRecord[] = [];
  topics = new Map<string, TopicRecord>();
  topicGenerations: { id: string; userId: string; createdAt: Date }[] = [];
  wordUses: WordUseRecord[] = [];
  mistakes: MistakeRecord[] = [];
  videos: MessageVideoRecord[] = [];
  images: MessageImageRecord[] = [];
  reports = new Map<string, SessionReportRecord>();
  memories: StoredMemory[] = [];
  /** Sessions whose memories were made (`sessions.memories_made_at`). */
  remembered = new Set<string>();

  messagesOf(sessionId: string): MessageRecord[] {
    return this.messages.filter((m) => m.sessionId === sessionId).sort((a, b) => a.seq - b.seq);
  }
}

/** Whether a plan stands where a compare-and-set expects it. */
function isAt(plan: PlanCursor, expected: PlanCursor): boolean {
  return plan.stage === expected.stage && plan.stageTurns === expected.stageTurns;
}

/** A clock that moves 1 ms per call, so ordering by time is stable in tests. */
function tick(): () => Date {
  let last = 0;
  return () => {
    last = Math.max(Date.now(), last + 1);
    return new Date(last);
  };
}

export class InMemorySessionRepository extends SessionRepository {
  private readonly now = tick();

  constructor(private readonly store: InMemoryStore) {
    super();
  }

  create({
    topicId = null,
    topicSnapshot = null,
    imageTheme = null,
    weaknessFocus,
    plan = null,
    startedAt = this.now(),
    ...session
  }: NewSession): Promise<SessionRecord> {
    const record: SessionRecord = {
      ...session,
      plan: plan
        ? {
            lengthMin: plan.lengthMin,
            partnerRole: plan.partnerRole,
            stage: 'greeting',
            stageTurns: 0,
            stageStartedAt: plan.stageStartedAt,
            warmupSkipped: plan.warmupSkipped,
          }
        : null,
      topicId,
      topicSnapshot,
      imageTheme,
      id: randomUUID(),
      status: 'open',
      startedAt,
      endedAt: null,
      durationSec: null,
      turnCount: 0,
      weaknessFocus: weaknessFocus ?? null,
    };
    this.store.sessions.set(record.id, record);
    return Promise.resolve({ ...record });
  }

  findOwned(id: string, userId: string): Promise<SessionRecord | null> {
    const session = this.store.sessions.get(id);
    return Promise.resolve(session && session.userId === userId ? { ...session } : null);
  }

  listOwned(userId: string, { skip, take }: SessionPageRequest) {
    const own = [...this.store.sessions.values()]
      .filter((s) => s.userId === userId)
      .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
    return Promise.resolve({
      items: own.slice(skip, skip + take).map((s) => ({ ...s })),
      total: own.length,
    });
  }

  lastImageTheme(userId: string): Promise<ImageStoredTheme | null> {
    const newest = [...this.store.sessions.values()]
      .filter((s) => s.userId === userId && s.imageTheme !== null)
      .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())[0];
    return Promise.resolve(newest?.imageTheme ?? null);
  }

  findRecentPractice(userId: string, since: Date): Promise<SessionRecord | null> {
    const newest = [...this.store.sessions.values()]
      .filter((s) => s.userId === userId && s.status === 'open' && s.weaknessFocus !== null)
      .filter((s) => s.startedAt >= since)
      .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())[0];
    return Promise.resolve(newest ? { ...newest } : null);
  }

  incrementTurnCount(id: string): Promise<number> {
    const session = this.store.sessions.get(id);
    if (!session) return Promise.reject(new Error(`no session ${id}`));
    session.turnCount += 1;
    return Promise.resolve(session.turnCount);
  }

  advancePlan(id: string, expected: PlanCursor, change: PlanChange): Promise<boolean> {
    try {
      assertPlanForward(expected, change);
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
    const session = this.store.sessions.get(id);
    const plan = session?.plan;
    if (!session || !plan || session.status !== 'open' || !isAt(plan, expected)) {
      return Promise.resolve(false);
    }
    // A new object, so copies handed out earlier do not change under their readers.
    session.plan = {
      ...plan,
      stage: change.stage,
      stageTurns: change.stageTurns,
      stageStartedAt: change.stageStartedAt ?? plan.stageStartedAt,
      warmupSkipped: change.warmupSkipped ?? plan.warmupSkipped,
    };
    return Promise.resolve(true);
  }

  end(
    id: string,
    userId: string,
    endedAt: Date,
    event: (session: SessionRecord) => NewOutboxEvent,
  ): Promise<EndResult | null> {
    const session = this.store.sessions.get(id);
    if (!session || session.userId !== userId) return Promise.resolve(null);
    if (session.status === 'ended')
      return Promise.resolve({ session: { ...session }, ended: false });
    Object.assign(session, {
      status: 'ended',
      endedAt,
      durationSec: durationSec(session.startedAt, endedAt),
    });
    const { eventId, type, envelope } = event({ ...session });
    this.store.outbox.push({ eventId, type, envelope, createdAt: this.now(), publishedAt: null });
    return Promise.resolve({ session: { ...session }, ended: true });
  }
}

export class InMemoryMessageRepository extends MessageRepository {
  private readonly now = tick();

  constructor(private readonly store: InMemoryStore) {
    super();
  }

  append(sessionId: string, message: NewMessage): Promise<MessageRecord> {
    const seq = this.store.messagesOf(sessionId).length + 1;
    const record: MessageRecord = {
      id: randomUUID(),
      sessionId,
      seq,
      author: message.author,
      content: message.content,
      state: message.state,
      errorCode: message.errorCode ?? null,
      createdAt: this.now(),
      audioKey: null,
      audioDurationMs: message.audioDurationMs ?? null,
      words: message.words ?? null,
      videoOfferTopic: message.videoOfferTopic ?? null,
      imageStep: message.imageStep ?? null,
    };
    this.store.messages.push(record);
    return Promise.resolve({ ...record });
  }

  listBySession(sessionId: string): Promise<MessageRecord[]> {
    return Promise.resolve(this.store.messagesOf(sessionId).map((m) => ({ ...m })));
  }

  setAudioKey(messageId: string, audioKey: string | null): Promise<void> {
    const message = this.store.messages.find((m) => m.id === messageId);
    if (message) message.audioKey = audioKey;
    return Promise.resolve();
  }

  clearAudioKeysOf(userId: string): Promise<void> {
    for (const message of this.store.messages) {
      if (this.store.sessions.get(message.sessionId)?.userId === userId) message.audioKey = null;
    }
    return Promise.resolve();
  }

  findInSession(sessionId: string, messageId: string): Promise<MessageRecord | null> {
    const found = this.store.messages.find((m) => m.id === messageId && m.sessionId === sessionId);
    return Promise.resolve(found ? { ...found } : null);
  }

  recent(sessionId: string, limit: number): Promise<MessageRecord[]> {
    return Promise.resolve(
      this.store
        .messagesOf(sessionId)
        .slice(-limit)
        .map((m) => ({ ...m })),
    );
  }
}

export class InMemoryOutboxRepository extends OutboxRepository {
  constructor(private readonly store: InMemoryStore) {
    super();
  }

  pending(limit: number): Promise<OutboxRecord[]> {
    return Promise.resolve(
      this.store.outbox
        .filter((e) => !e.publishedAt)
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
        .slice(0, limit),
    );
  }

  markPublished(eventId: string, at: Date): Promise<void> {
    const event = this.store.outbox.find((e) => e.eventId === eventId);
    if (event && !event.publishedAt) event.publishedAt = at;
    return Promise.resolve();
  }
}

/** Same rules as PrismaTopicRepository: owner filter, library by title, own newest first. */
export class InMemoryTopicRepository extends TopicRepository {
  private readonly now = tick();

  constructor(private readonly store: InMemoryStore) {
    super();
  }

  listLibrary(filter: LibraryFilter, page: TopicPageRequest): Promise<TopicList> {
    const q = filter.q?.toLowerCase();
    const items = this.all()
      .filter((t) => t.kind === 'library')
      .filter((t) => !filter.level || t.level === filter.level)
      .filter((t) => !filter.category || t.category === filter.category)
      .filter((t) => !q || t.title.toLowerCase().includes(q))
      .sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
    return Promise.resolve(paged(items, page));
  }

  findVisible(id: string, userId: string): Promise<TopicRecord | null> {
    const topic = this.store.topics.get(id);
    const visible = topic && (topic.kind === 'library' || topic.ownerId === userId);
    return Promise.resolve(visible ? copy(topic) : null);
  }

  listOwn(userId: string, page: TopicPageRequest): Promise<TopicList> {
    const items = this.all()
      .filter((t) => t.kind === 'own' && t.ownerId === userId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return Promise.resolve(paged(items, page));
  }

  createOwn(userId: string, topic: NewOwnTopic): Promise<TopicRecord> {
    const at = this.now();
    const record: TopicRecord = {
      ...structuredClone(topic),
      id: randomUUID(),
      kind: 'own',
      slug: null,
      ownerId: userId,
      contentHash: null,
      createdAt: at,
      updatedAt: at,
    };
    this.store.topics.set(record.id, record);
    return Promise.resolve(copy(record));
  }

  updateOwn(id: string, userId: string, content: TopicContent): Promise<TopicRecord | null> {
    const topic = this.store.topics.get(id);
    if (!topic || topic.kind !== 'own' || topic.ownerId !== userId) return Promise.resolve(null);
    Object.assign(topic, structuredClone(content), { updatedAt: this.now() });
    return Promise.resolve(copy(topic));
  }

  deleteOwn(id: string, userId: string): Promise<boolean> {
    const topic = this.store.topics.get(id);
    if (!topic || topic.kind !== 'own' || topic.ownerId !== userId) return Promise.resolve(false);
    this.store.topics.delete(id);
    // sessions.topic_id is ON DELETE SET NULL; the snapshot stays.
    for (const session of this.store.sessions.values()) {
      if (session.topicId === id) session.topicId = null;
    }
    return Promise.resolve(true);
  }

  upsertLibrary({ slug, contentHash, ...content }: LibraryTopicInput): Promise<UpsertOutcome> {
    const current = this.all().find((t) => t.slug === slug);
    if (current?.contentHash === contentHash) return Promise.resolve('unchanged');
    if (current) {
      Object.assign(current, structuredClone(content), { contentHash, updatedAt: this.now() });
      return Promise.resolve('updated');
    }
    const at = this.now();
    const record: TopicRecord = {
      ...structuredClone(content),
      id: randomUUID(),
      kind: 'library',
      slug,
      ownerId: null,
      request: null,
      contentHash,
      createdAt: at,
      updatedAt: at,
    };
    this.store.topics.set(record.id, record);
    return Promise.resolve('created');
  }

  private all(): TopicRecord[] {
    return [...this.store.topics.values()];
  }
}

function copy(topic: TopicRecord): TopicRecord {
  return structuredClone(topic);
}

function paged(items: TopicRecord[], { skip, take }: TopicPageRequest): TopicList {
  return { items: items.slice(skip, skip + take).map(copy), total: items.length };
}

/** Same rule as the database: a word is stored once per session. */
export class InMemoryWordUseRepository extends WordUseRepository {
  private readonly now = tick();

  constructor(private readonly store: InMemoryStore) {
    super();
  }

  insertNew(sessionId: string, uses: NewWordUse[]): Promise<string[]> {
    const inserted: string[] = [];
    for (const use of uses) {
      const exists = this.store.wordUses.some(
        (u) => u.sessionId === sessionId && u.word === use.word,
      );
      if (exists) continue;
      this.store.wordUses.push({ sessionId, ...use, usedAt: this.now() });
      inserted.push(use.word);
    }
    return Promise.resolve(inserted);
  }

  listBySession(sessionId: string): Promise<WordUseRecord[]> {
    return Promise.resolve(
      this.store.wordUses.filter((u) => u.sessionId === sessionId).map((u) => ({ ...u })),
    );
  }

  countBySessions(sessionIds: string[]): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    const wanted = new Set(sessionIds);
    for (const use of this.store.wordUses) {
      if (!wanted.has(use.sessionId)) continue;
      counts.set(use.sessionId, (counts.get(use.sessionId) ?? 0) + 1);
    }
    return Promise.resolve(counts);
  }
}

export class InMemoryTopicGenerationRepository extends TopicGenerationRepository {
  constructor(private readonly store: InMemoryStore) {
    super();
  }

  recordAttempt(userId: string, at: Date): Promise<void> {
    this.store.topicGenerations.push({ id: randomUUID(), userId, createdAt: at });
    return Promise.resolve();
  }

  recentAttempts(userId: string, since: Date): Promise<Date[]> {
    return Promise.resolve(
      this.store.topicGenerations
        .filter((row) => row.userId === userId && row.createdAt.getTime() > since.getTime())
        .map((row) => row.createdAt)
        .sort((a, b) => a.getTime() - b.getTime()),
    );
  }

  /** Synchronous check-and-insert: atomic in a single Node.js tick, like the database lock. */
  tryRecordAttempt(userId: string, at: Date, since: Date, limit: number): Promise<AttemptOutcome> {
    const recent = this.store.topicGenerations
      .filter((row) => row.userId === userId && row.createdAt.getTime() > since.getTime())
      .map((row) => row.createdAt)
      .sort((a, b) => a.getTime() - b.getTime());
    if (recent.length >= limit)
      return Promise.resolve({ recorded: false, oldest: recent[0] ?? at });
    this.store.topicGenerations.push({ id: randomUUID(), userId, createdAt: at });
    return Promise.resolve({ recorded: true });
  }
}

/** Same rules as the database: owner filter, unique (message, position), cascade is done by the caller. */
export class InMemoryMistakeRepository extends MistakeRepository {
  private readonly now = tick();
  private nextId = 1;

  constructor(private readonly store: InMemoryStore) {
    super();
  }

  saveAll(items: NewMistake[]): Promise<MistakeRecord[]> {
    const saved: MistakeRecord[] = [];
    for (const item of items) {
      const exists = this.store.mistakes.some(
        (m) => m.messageId === item.messageId && m.position === item.position,
      );
      if (exists) continue;
      const id = `c${String(this.nextId++).padStart(7, '0')}-0000-4000-8000-000000000000`;
      const record: MistakeRecord = { ...item, id, dismissedAt: null, createdAt: this.now() };
      this.store.mistakes.push(record);
      saved.push({ ...record });
    }
    return Promise.resolve(saved);
  }

  listBySession(userId: string, sessionId: string): Promise<MistakeRecord[]> {
    if (this.store.sessions.get(sessionId)?.userId !== userId) return Promise.resolve([]);
    const seq = (messageId: string) =>
      this.store.messages.find((m) => m.id === messageId)?.seq ?? 0;
    return Promise.resolve(
      this.store.mistakes
        .filter((m) => m.sessionId === sessionId)
        .sort((a, b) => seq(a.messageId) - seq(b.messageId) || a.position - b.position)
        .map((m) => this.withSimilar(m)),
    );
  }

  private withSimilar(m: MistakeRecord): MistakeRecord {
    const similar = this.store.mistakes.find((x) => x.id === m.similarMistakeId);
    return { ...m, similarMistake: similar ? this.asSimilar(similar) : null };
  }

  private asSimilar({ id, corrected, dismissedAt, createdAt, messageId }: MistakeRecord) {
    const content = this.store.messages.find((x) => x.id === messageId)?.content ?? '';
    return { id, corrected, dismissedAt, createdAt, message: { content } };
  }

  /** Not dismissed mistakes with a rule from the learner's other sessions, latest first. */
  private earlier(userId: string, sessionId: string): MistakeRecord[] {
    return this.store.mistakes
      .filter(
        (m) =>
          m.rule &&
          !m.dismissedAt &&
          m.sessionId !== sessionId &&
          this.store.sessions.get(m.sessionId)?.userId === userId,
      )
      .reverse();
  }

  earlierRules(userId: string, sessionId: string): Promise<string[]> {
    const rules = this.earlier(userId, sessionId).flatMap((m) => m.rule ?? []);
    return Promise.resolve([...new Set(rules)].slice(0, MAX_EARLIER_RULES));
  }

  findSameRule(
    userId: string,
    sessionId: string,
    rules: string[],
  ): Promise<Map<string, SimilarMistake>> {
    const found = new Map<string, SimilarMistake>();
    for (const m of this.earlier(userId, sessionId)) {
      if (m.rule && rules.includes(m.rule) && !found.has(m.rule)) {
        found.set(m.rule, this.asSimilar(m));
      }
    }
    return Promise.resolve(found);
  }

  cardsOfMessages(messageIds: string[]): Promise<Map<string, MistakeRecord[]>> {
    const cards = new Map<string, MistakeRecord[]>();
    for (const m of this.store.mistakes) {
      if (!m.cardShown || !messageIds.includes(m.messageId)) continue;
      cards.set(m.messageId, [...(cards.get(m.messageId) ?? []), this.withSimilar(m)]);
    }
    for (const list of cards.values()) list.sort((a, b) => a.position - b.position);
    return Promise.resolve(cards);
  }

  countCategoriesBefore(
    sessionId: string,
    beforeSeq: number,
  ): Promise<Map<MistakeRecord['category'], number>> {
    const counts = new Map<MistakeRecord['category'], number>();
    for (const m of this.store.mistakes) {
      const message = this.store.messages.find((x) => x.id === m.messageId);
      if (m.sessionId !== sessionId || m.dismissedAt || !message || message.seq >= beforeSeq) {
        continue;
      }
      counts.set(m.category, (counts.get(m.category) ?? 0) + 1);
    }
    return Promise.resolve(counts);
  }

  dismiss(userId: string, sessionId: string, mistakeId: string, now: Date): Promise<boolean> {
    const mistake = this.store.mistakes.find(
      (m) => m.id === mistakeId && m.sessionId === sessionId,
    );
    if (!mistake || this.store.sessions.get(sessionId)?.userId !== userId) {
      return Promise.resolve(false);
    }
    mistake.dismissedAt ??= now;
    return Promise.resolve(true);
  }
}

/** Feature 006: cards under partner messages, with the owner filter of the database adapter. */
export class InMemoryMessageVideoRepository extends MessageVideoRepository {
  private readonly now = tick();
  private nextId = 1;

  constructor(private readonly store: InMemoryStore) {
    super();
  }

  saveAll(items: NewMessageVideo[]): Promise<MessageVideoRecord[]> {
    const saved: MessageVideoRecord[] = [];
    for (const item of items) {
      const exists = this.store.videos.some(
        (v) => v.messageId === item.messageId && v.position === item.position,
      );
      if (exists) continue;
      const record: MessageVideoRecord = {
        ...item,
        id: item.id ?? `00000000-0000-4000-8000-${String(this.nextId++).padStart(12, '0')}`,
        followedUpAt: null,
        createdAt: this.now(),
      };
      this.store.videos.push(record);
      saved.push({ ...record });
    }
    return Promise.resolve(saved);
  }

  cardsOfMessages(messageIds: string[]): Promise<Map<string, MessageVideoRecord[]>> {
    const cards = new Map<string, MessageVideoRecord[]>();
    const rows = this.store.videos
      .filter((v) => messageIds.includes(v.messageId))
      .sort((a, b) => a.position - b.position);
    for (const row of rows)
      cards.set(row.messageId, [...(cards.get(row.messageId) ?? []), { ...row }]);
    return Promise.resolve(cards);
  }

  findCard(
    userId: string,
    sessionId: string,
    messageId: string,
    videoId: string,
  ): Promise<MessageVideoRecord | null> {
    const owned = this.store.sessions.get(sessionId)?.userId === userId;
    const inSession = this.store.messages.some(
      (m) => m.id === messageId && m.sessionId === sessionId,
    );
    const found = this.store.videos.find((v) => v.messageId === messageId && v.videoId === videoId);
    return Promise.resolve(owned && inSession && found ? { ...found } : null);
  }

  markFollowedUp(cardId: string, now: Date): Promise<boolean> {
    const card = this.store.videos.find((v) => v.id === cardId);
    if (!card || card.followedUpAt) return Promise.resolve(false);
    card.followedUpAt = now;
    return Promise.resolve(true);
  }
}

/** Every column an upload row leaves empty. */
const NO_PHOTO = {
  provider: null,
  providerImageId: null,
  url: null,
  thumbUrl: null,
  width: null,
  height: null,
  alt: null,
  photographer: null,
  photographerUrl: null,
  pageUrl: null,
  subject: null,
  reportUrl: null,
} as const;

/** Feature 007: pictures under messages, with the same rules as the database adapter. */
export class InMemoryMessageImageRepository extends MessageImageRepository {
  private readonly now = tick();
  private nextId = 1;

  constructor(private readonly store: InMemoryStore) {
    super();
  }

  saveAll(items: NewMessageImage[]): Promise<MessageImageRecord[]> {
    let ready: NewMessageImage[];
    try {
      ready = prepareImages(items);
    } catch (error) {
      // Like the database adapter, a refusal is a rejected promise, never a throw.
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
    const saved: MessageImageRecord[] = [];
    for (const item of ready) {
      const exists = this.store.images.some(
        (row) => row.messageId === item.messageId && row.position === item.position,
      );
      if (exists) continue;
      const record = this.toRecord(item);
      this.store.images.push(record);
      saved.push({ ...record });
    }
    return Promise.resolve(saved);
  }

  /** A row as the database would store it: an upload keeps nothing about the photo. */
  private toRecord(item: NewMessageImage): MessageImageRecord {
    return {
      ...NO_PHOTO,
      ...(item.kind === 'stock' ? { ...item, reportUrl: item.reportUrl ?? null } : {}),
      id: item.id ?? `00000000-0000-4000-9000-${String(this.nextId++).padStart(12, '0')}`,
      messageId: item.messageId,
      position: item.position,
      kind: item.kind,
      createdAt: this.now(),
    };
  }

  cardsOfMessages(messageIds: string[]): Promise<Map<string, MessageImageRecord[]>> {
    const cards = new Map<string, MessageImageRecord[]>();
    const rows = this.store.images
      .filter((row) => messageIds.includes(row.messageId))
      .sort((a, b) => a.position - b.position);
    for (const row of rows) {
      cards.set(row.messageId, [...(cards.get(row.messageId) ?? []), { ...row }]);
    }
    return Promise.resolve(cards);
  }

  seenOfSession(sessionId: string): Promise<SeenImage[]> {
    const inSession = new Set(this.store.messagesOf(sessionId).map((m) => m.id));
    return Promise.resolve(
      this.store.images.flatMap((row) =>
        row.kind === 'stock' && row.provider && row.providerImageId && inSession.has(row.messageId)
          ? [{ provider: row.provider, providerImageId: row.providerImageId }]
          : [],
      ),
    );
  }

  latestWithStock(sessionId: string): Promise<MessageImageRecord[]> {
    const partner = this.store
      .messagesOf(sessionId)
      .filter((m) => m.author === 'partner')
      .reverse();
    for (const message of partner) {
      const rows = this.store.images
        .filter((row) => row.messageId === message.id && row.kind === 'stock')
        .sort((a, b) => a.position - b.position);
      if (rows.length > 0) return Promise.resolve(rows.map((row) => ({ ...row })));
    }
    return Promise.resolve([]);
  }
}

/** Same rules as PostgreSQL: one report per session, validated metrics, owner-scoped read. */
export class InMemorySessionReportRepository extends SessionReportRepository {
  private readonly now = tick();
  private nextId = 1;

  constructor(private readonly store: InMemoryStore) {
    super();
  }

  async upsert(item: NewSessionReport): Promise<SessionReportRecord> {
    const clean = prepareSessionReport(item);
    if (!this.store.sessions.has(clean.sessionId)) {
      throw new InvalidSessionReport('session does not exist');
    }
    const existing = this.store.reports.get(clean.sessionId);
    const record: SessionReportRecord = {
      ...clean,
      practice: clean.practice ?? null,
      goalResults: clean.goalResults ?? null,
      analysedRecentOnly: Boolean(clean.analysedRecentOnly),
      retryCount: existing?.retryCount ?? 0,
      failureKind: null,
      id: existing?.id ?? `00000000-0000-4000-9100-${String(this.nextId++).padStart(12, '0')}`,
      createdAt: existing?.createdAt ?? this.now(),
    };
    this.store.reports.set(clean.sessionId, cloneReport(record));
    return Promise.resolve(cloneReport(record));
  }

  async saveAndEnqueue(
    item: NewSessionReport,
    event: (report: SessionReportRecord) => NewOutboxEvent | NewOutboxEvent[],
  ): Promise<{ report: SessionReportRecord; saved: boolean }> {
    const existing = this.store.reports.get(item.sessionId);
    if (existing && (existing.status === 'ready' || existing.status === 'short')) {
      return { report: cloneReport(existing), saved: false };
    }
    const report = await this.upsert(item);
    for (const { eventId, type, envelope } of toEventList(event(report))) {
      this.store.outbox.push({ eventId, type, envelope, createdAt: this.now(), publishedAt: null });
    }
    return { report, saved: true };
  }

  createPending(sessionId: string): Promise<SessionReportRecord> {
    const existing = this.store.reports.get(sessionId);
    if (existing) return Promise.resolve(cloneReport(existing));
    return this.upsert({
      sessionId,
      status: 'pending',
      summary: '',
      corrections: [],
      vocabulary: [],
      goodPhrases: [],
      reviewItems: [],
      practiceMinutes: 0,
      wordsPerMinute: null,
      fillerCount: 0,
      avgTurnWords: 0,
      avgPronunciationScore: null,
    });
  }

  async markUnavailable(
    sessionId: string,
    failureKind: ReportFailureKind,
  ): Promise<SessionReportRecord | null> {
    const existing = this.store.reports.get(sessionId);
    if (existing && (existing.status === 'ready' || existing.status === 'short')) return null;
    const pending = existing ?? (await this.createPending(sessionId));
    const record: SessionReportRecord = { ...pending, status: 'unavailable', failureKind };
    this.store.reports.set(sessionId, cloneReport(record));
    return cloneReport(record);
  }

  requestRetry(
    userId: string,
    sessionId: string,
    event: () => NewOutboxEvent,
  ): Promise<RetryOutcome> {
    const row =
      this.store.sessions.get(sessionId)?.userId === userId
        ? this.store.reports.get(sessionId)
        : undefined;
    if (!row) return Promise.resolve({ outcome: 'missing' });
    if (row.status !== 'unavailable') return Promise.resolve({ outcome: 'not_unavailable' });
    if (row.retryCount >= REPORT_RETRY_LIMIT) return Promise.resolve({ outcome: 'limit' });
    this.store.reports.set(sessionId, {
      ...cloneReport(row),
      status: 'pending',
      retryCount: row.retryCount + 1,
      failureKind: null,
    });
    const { eventId, type, envelope } = event();
    this.store.outbox.push({ eventId, type, envelope, createdAt: this.now(), publishedAt: null });
    return Promise.resolve({
      outcome: 'accepted',
      retriesLeft: REPORT_RETRY_LIMIT - row.retryCount - 1,
    });
  }

  findBySession(userId: string, sessionId: string): Promise<SessionReportRecord | null> {
    if (this.store.sessions.get(sessionId)?.userId !== userId) return Promise.resolve(null);
    return this.findBySessionId(sessionId);
  }

  findBySessionId(sessionId: string): Promise<SessionReportRecord | null> {
    const found = this.store.reports.get(sessionId);
    return Promise.resolve(found ? cloneReport(found) : null);
  }
}

function cloneReport(record: SessionReportRecord): SessionReportRecord {
  return {
    ...record,
    corrections: record.corrections.map((c) => ({ ...c })),
    vocabulary: record.vocabulary.map((v) => ({ ...v })),
    goodPhrases: record.goodPhrases.map((p) => ({ ...p })),
    reviewItems: record.reviewItems.map((r) => ({ ...r })),
    practice: record.practice ? structuredClone(record.practice) : null,
    goalResults: record.goalResults ? structuredClone(record.goalResults) : null,
  };
}

/** Overrides for `Test.createTestingModule(...).overrideProvider(...)`. */
export function inMemoryRepositories(store = new InMemoryStore()) {
  return {
    store,
    providers: [
      [SessionRepository, new InMemorySessionRepository(store)],
      [MessageRepository, new InMemoryMessageRepository(store)],
      [OutboxRepository, new InMemoryOutboxRepository(store)],
      [TopicRepository, new InMemoryTopicRepository(store)],
      [TopicGenerationRepository, new InMemoryTopicGenerationRepository(store)],
      [WordUseRepository, new InMemoryWordUseRepository(store)],
      [MistakeRepository, new InMemoryMistakeRepository(store)],
      [MessageVideoRepository, new InMemoryMessageVideoRepository(store)],
      [MessageImageRepository, new InMemoryMessageImageRepository(store)],
      [SessionReportRepository, new InMemorySessionReportRepository(store)],
      [LearnerDataRepository, new InMemoryLearnerDataRepository(store)],
      [MemoryRepository, new InMemoryMemoryRepository(store)],
    ] as const,
  };
}

/** Feature 016: the rules of `PrismaMemoryRepository` without its limit of 100. */
export class InMemoryMemoryRepository extends MemoryRepository {
  constructor(private readonly store: InMemoryStore) {
    super();
  }

  list(userId: string): Promise<MemoryRecord[]> {
    const own = this.store.memories.filter((m) => m.userId === userId);
    return Promise.resolve(
      own
        .sort((a, b) => b.lastSeenAt.getTime() - a.lastSeenAt.getTime())
        .map(({ id, kind, text, sessionId, lastSeenAt, source }) => ({
          id,
          kind,
          text,
          sessionId,
          lastSeenAt,
          source,
        })),
    );
  }

  delete(userId: string, id: string): Promise<boolean> {
    const before = this.store.memories.length;
    this.store.memories = this.store.memories.filter((m) => m.id !== id || m.userId !== userId);
    return Promise.resolve(this.store.memories.length < before);
  }

  search(userId: string, vector: number[], limit: number): Promise<FoundMemory[]> {
    // The fake vectors have length 1, so the dot product is the closeness.
    const closeness = (m: StoredMemory) =>
      (m.embedding ?? []).reduce((sum, value, i) => sum + value * (vector[i] ?? 0), 0);
    return Promise.resolve(
      this.store.memories
        .filter((m) => m.userId === userId && m.embedding)
        .sort((a, b) => closeness(b) - closeness(a))
        .slice(0, limit)
        .map(({ id, text, lastSeenAt }) => ({ id, text, lastSeenAt })),
    );
  }

  async longestUnused(userId: string): Promise<FoundMemory | null> {
    const usedAt = ({ id }: MemoryRecord) =>
      this.store.memories.find((m) => m.id === id)?.lastUsedAt?.getTime() ?? 0;
    const [first] = (await this.list(userId)).sort((a, b) => usedAt(a) - usedAt(b));
    return first ? { id: first.id, text: first.text, lastSeenAt: first.lastSeenAt } : null;
  }

  markUsed(userId: string, ids: string[], now: Date): Promise<void> {
    this.store.memories = this.store.memories.map((m) =>
      m.userId === userId && ids.includes(m.id) ? { ...m, lastUsedAt: now } : m,
    );
    return Promise.resolve();
  }

  saveForSession(userId: string, sessionId: string, changes: MemoryChange[]): Promise<boolean> {
    const { store } = this;
    if (!store.sessions.has(sessionId) || store.remembered.has(sessionId)) {
      return Promise.resolve(false);
    }
    store.remembered.add(sessionId);
    for (const change of changes) {
      const source = store.messages.find((m) => m.id === change.sourceMessageId)?.content ?? '';
      const seen = { sessionId, source, lastSeenAt: change.saidAt };
      if (change.action === 'repeat') {
        store.memories = store.memories.map((m) =>
          m.id === change.existingId ? { ...m, ...seen } : m,
        );
        continue;
      }
      if (change.action === 'replace') {
        store.memories = store.memories.filter((m) => m.id !== change.existingId);
      }
      const { kind, text, embedding } = change;
      store.memories.push({ id: randomUUID(), userId, kind, text, embedding, ...seen });
    }
    return Promise.resolve(true);
  }

  isDone(sessionId: string): Promise<boolean> {
    return Promise.resolve(this.store.remembered.has(sessionId));
  }

  withoutVector(limit: number): Promise<{ id: string; text: string }[]> {
    return Promise.resolve(this.store.memories.filter((m) => !m.embedding).slice(0, limit));
  }

  setVector(id: string, vector: number[]): Promise<void> {
    this.store.memories = this.store.memories.map((m) =>
      m.id === id ? { ...m, embedding: vector } : m,
    );
    return Promise.resolve();
  }
}

/** Feature 015: the in-memory twin of `PrismaLearnerDataRepository`, with the same cascade. */
export class InMemoryLearnerDataRepository extends LearnerDataRepository {
  /** Set to make the next call fail, to test retries. */
  failing = false;

  constructor(private readonly store: InMemoryStore) {
    super();
  }

  deleteAllOf(userId: string): Promise<ErasedRows> {
    if (this.failing) return Promise.reject(new Error('database down'));
    const { store } = this;
    const sessionIds = new Set(
      [...store.sessions.values()].filter((s) => s.userId === userId).map((s) => s.id),
    );
    for (const id of sessionIds) {
      store.sessions.delete(id);
      store.reports.delete(id);
    }
    const messageIds = new Set(
      store.messages.filter((m) => sessionIds.has(m.sessionId)).map((m) => m.id),
    );
    store.messages = store.messages.filter((m) => !sessionIds.has(m.sessionId));
    store.videos = store.videos.filter((v) => !messageIds.has(v.messageId));
    store.images = store.images.filter((i) => !messageIds.has(i.messageId));
    store.wordUses = store.wordUses.filter((w) => !sessionIds.has(w.sessionId));
    store.mistakes = store.mistakes.filter((m) => !sessionIds.has(m.sessionId));
    store.memories = store.memories.filter((m) => !sessionIds.has(m.sessionId));
    const topicIds = [...store.topics.values()]
      .filter((t) => t.ownerId === userId)
      .map((t) => t.id);
    for (const id of topicIds) store.topics.delete(id);
    const generations = store.topicGenerations.filter((g) => g.userId === userId).length;
    store.topicGenerations = store.topicGenerations.filter((g) => g.userId !== userId);
    const ofLearner = ({ envelope }: OutboxRecord) =>
      (envelope as { payload: { userId?: string } }).payload.userId === userId;
    const events = store.outbox.filter(ofLearner).length;
    store.outbox = store.outbox.filter((e) => !ofLearner(e));
    return Promise.resolve({
      sessions: sessionIds.size,
      topics: topicIds.length,
      topicGenerations: generations,
      events,
    });
  }
}
