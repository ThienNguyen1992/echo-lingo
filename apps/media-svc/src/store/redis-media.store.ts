import Redis from 'ioredis';

import { MediaStore } from './media-store';

/** Adapter pattern: `MediaStore` on Redis. A failure surfaces as a rejected call, never as an event. */
export class RedisMediaStore extends MediaStore {
  private readonly redis: Redis;
  private opening?: Promise<void>;

  constructor(url: string) {
    super();
    this.redis = new Redis(url, {
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      lazyConnect: true,
    });
    this.redis.on('error', () => undefined);
  }

  async getJson(key: string): Promise<unknown> {
    await this.ready();
    const text = await this.redis.get(key);
    if (text === null) return null;
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }

  async setJson(key: string, value: unknown, ttlSec: number): Promise<void> {
    await this.ready();
    await this.redis.set(key, JSON.stringify(value), 'EX', ttlSec);
  }

  async increment(key: string, by: number, ttlSec: number): Promise<number> {
    await this.ready();
    const results = await this.redis.multi().incrby(key, by).ttl(key).exec();
    const value = Number(results?.[0]?.[1] ?? 0);
    if (Number(results?.[1]?.[1] ?? -1) < 0) await this.redis.expire(key, ttlSec);
    return value;
  }

  async counter(key: string): Promise<number> {
    await this.ready();
    return Number((await this.redis.get(key)) ?? 0);
  }

  async ttl(key: string): Promise<number> {
    await this.ready();
    return Math.max(0, await this.redis.ttl(key));
  }

  override async close(): Promise<void> {
    this.redis.disconnect();
  }

  private async ready(): Promise<void> {
    // Calls that arrive while the first one connects wait for the same connection.
    if (this.redis.status === 'wait') {
      this.opening = this.redis.connect().finally(() => (this.opening = undefined));
    }
    await this.opening;
  }
}
