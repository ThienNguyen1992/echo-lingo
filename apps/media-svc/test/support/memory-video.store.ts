import { VideoStore } from '../../src/videos/video-store';

/** In-process stand-in for Redis with a clock the tests can move (same rules as the real store). */
export class MemoryVideoStore extends VideoStore {
  private readonly values = new Map<string, { value: unknown; expiresAt: number }>();
  /** Set to make every call fail, like an unreachable Redis. */
  down = false;

  constructor(public now: () => number = () => Date.now()) {
    super();
  }

  advance(ms: number): void {
    const start = this.now();
    this.now = () => start + ms;
  }

  async getJson(key: string): Promise<unknown> {
    this.check();
    return this.live(key)?.value ?? null;
  }

  async setJson(key: string, value: unknown, ttlSec: number): Promise<void> {
    this.check();
    this.values.set(key, { value, expiresAt: this.now() + ttlSec * 1000 });
  }

  async increment(key: string, by: number, ttlSec: number): Promise<number> {
    this.check();
    const current = this.live(key);
    const next = Number(current?.value ?? 0) + by;
    this.values.set(key, {
      value: next,
      expiresAt: current?.expiresAt ?? this.now() + ttlSec * 1000,
    });
    return next;
  }

  async counter(key: string): Promise<number> {
    this.check();
    return Number(this.live(key)?.value ?? 0);
  }

  async ttl(key: string): Promise<number> {
    this.check();
    const entry = this.live(key);
    return entry ? Math.ceil((entry.expiresAt - this.now()) / 1000) : 0;
  }

  keys(): string[] {
    return [...this.values.keys()].filter((key) => this.live(key));
  }

  private live(key: string) {
    const entry = this.values.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.now()) {
      this.values.delete(key);
      return undefined;
    }
    return entry;
  }

  private check(): void {
    if (this.down) throw new Error('store is down');
  }
}
