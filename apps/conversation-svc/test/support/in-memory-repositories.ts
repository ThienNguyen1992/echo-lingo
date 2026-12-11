import { randomUUID } from 'node:crypto';

import type { NewMessage } from '../../src/persistence/message.repository';
import { MessageRepository } from '../../src/persistence/message.repository';
import { OutboxRepository } from '../../src/persistence/outbox.repository';
import type { MessageRecord, OutboxRecord, SessionRecord } from '../../src/persistence/records';
import type {
  EndResult,
  NewOutboxEvent,
  NewSession,
  SessionPageRequest,
} from '../../src/persistence/session.repository';
import { durationSec, SessionRepository } from '../../src/persistence/session.repository';

/**
 * In-memory adapters of the repository ports, with the same rules as the database (owner filter,
 * `seq` per session, newest-first paging). Lets the HTTP tests run without PostgreSQL; the Prisma
 * adapters run against a real database in the compose stack (CI docker job).
 */
export class InMemoryStore {
  sessions = new Map<string, SessionRecord>();
  messages: MessageRecord[] = [];
  outbox: OutboxRecord[] = [];

  messagesOf(sessionId: string): MessageRecord[] {
    return this.messages.filter((m) => m.sessionId === sessionId).sort((a, b) => a.seq - b.seq);
  }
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

  create(session: NewSession): Promise<SessionRecord> {
    const record: SessionRecord = {
      ...session,
      id: randomUUID(),
      status: 'open',
      startedAt: this.now(),
      endedAt: null,
      durationSec: null,
      turnCount: 0,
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

  incrementTurnCount(id: string): Promise<number> {
    const session = this.store.sessions.get(id);
    if (!session) return Promise.reject(new Error(`no session ${id}`));
    session.turnCount += 1;
    return Promise.resolve(session.turnCount);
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

/** Overrides for `Test.createTestingModule(...).overrideProvider(...)`. */
export function inMemoryRepositories(store = new InMemoryStore()) {
  return {
    store,
    providers: [
      [SessionRepository, new InMemorySessionRepository(store)],
      [MessageRepository, new InMemoryMessageRepository(store)],
      [OutboxRepository, new InMemoryOutboxRepository(store)],
    ] as const,
  };
}
