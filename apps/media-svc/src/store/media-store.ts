/**
 * The few things media-svc keeps in Redis (feature 006 research R4; the image search of feature 007
 * shares it, so it is named after media, not videos): JSON values with a lifetime (the cache of
 * candidates) and counters with a lifetime (the day's units, each learner's hour). A small
 * port so the cache, the budget and the tests do not depend on the Redis client.
 *
 * Repository pattern (https://martinfowler.com/eaaCatalog/repository.html): the stored values are
 * read and written through this class; `RedisMediaStore` adapts it to Redis, tests use memory.
 */
export abstract class MediaStore {
  /** The stored value, or null when there is none or it has expired. */
  abstract getJson(key: string): Promise<unknown>;
  abstract setJson(key: string, value: unknown, ttlSec: number): Promise<void>;
  /** Adds `by` to the counter (creating it with the lifetime when new) and returns the new value. */
  abstract increment(key: string, by: number, ttlSec: number): Promise<number>;
  /** The counter's value, 0 when there is none. */
  abstract counter(key: string): Promise<number>;
  /** Seconds until the counter expires; 0 when there is none. */
  abstract ttl(key: string): Promise<number>;
  close?(): Promise<void>;
}

/** DI token of the store (the tests bind `MemoryMediaStore`). */
export const MEDIA_STORE = Symbol('MEDIA_STORE');
