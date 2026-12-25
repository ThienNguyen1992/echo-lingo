import { ACCESS_TOKEN_TTL_SECONDS } from '@echo-lingo/contracts';
import type { OnApplicationShutdown } from '@nestjs/common';
import Redis from 'ioredis';

/** The marker outlives the longest-lived access token by 5 minutes (data-model.md). */
export const DELETED_USER_TTL_SECONDS = ACCESS_TOKEN_TTL_SECONDS + 300;

/**
 * Port for "this learner's account was deleted" (feature 015 FR-009, research R4): the gateway
 * checks tokens without calling user-svc, so a deleted learner's token keeps passing its signature
 * check until it expires. Marking the id for a little longer than a token can live closes that gap.
 */
export abstract class DeletedUserStore {
  abstract mark(userId: string): Promise<void>;
  abstract isDeleted(userId: string): Promise<boolean>;
}

const keyOf = (userId: string) => `deleted-user:${userId}`;

/** Adapter pattern (https://refactoring.guru/design-patterns/adapter): the marker on Redis. */
export class RedisDeletedUserStore extends DeletedUserStore implements OnApplicationShutdown {
  private readonly redis: Redis;

  constructor(url: string) {
    super();
    this.redis = new Redis(url, { maxRetriesPerRequest: 1, enableOfflineQueue: false });
    // Failures surface as rejected calls (the guard fails open), not as unhandled events.
    this.redis.on('error', () => undefined);
  }

  async mark(userId: string): Promise<void> {
    await this.redis.set(keyOf(userId), '1', 'EX', DELETED_USER_TTL_SECONDS);
  }

  async isDeleted(userId: string): Promise<boolean> {
    return (await this.redis.exists(keyOf(userId))) === 1;
  }

  onApplicationShutdown(): void {
    this.redis.disconnect();
  }
}

/** In-process marker, used by the tests instead of Redis; `failing` simulates an outage. */
export class MemoryDeletedUserStore extends DeletedUserStore {
  readonly marked = new Map<string, number>();
  failing = false;

  mark(userId: string): Promise<void> {
    if (this.failing) return Promise.reject(new Error('redis down'));
    this.marked.set(userId, DELETED_USER_TTL_SECONDS);
    return Promise.resolve();
  }

  isDeleted(userId: string): Promise<boolean> {
    if (this.failing) return Promise.reject(new Error('redis down'));
    return Promise.resolve(this.marked.has(userId));
  }
}
