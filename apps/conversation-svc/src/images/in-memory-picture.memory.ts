import type { OnModuleDestroy, OnModuleInit } from '@nestjs/common';

import { PictureMemory } from './picture-memory';
import type { StoredPicture } from './picture-memory';

export interface PictureMemoryLimits {
  /** How long a picture stays, in seconds (FR-026: at most 2 hours). */
  ttlSec: number;
  /** Bytes of all pictures together. */
  maxBytes: number;
  /** Pictures of one session (research R6: 3). */
  perSession?: number;
}

interface Entry {
  sessionId: string;
  picture: StoredPicture;
  expiresAt: number;
}

const SWEEP_EVERY_MS = 60_000;

/**
 * `PictureMemory` in this process (data-model.md `PictureMemory.key`, `PictureMemory.mime`,
 * `PictureMemory.bytes`, `PictureMemory.expiresAt`): a `Map`, which keeps the order pictures came in, so
 * "the oldest leaves first" is the first key. Expired pictures are dropped when asked for and by
 * a sweep every minute (a timer that does not keep the process alive, stopped on shutdown).
 * Not read by any other service and never logged.
 *
 * Proxy / Repository-like in-process store (https://refactoring.guru/design-patterns/proxy): holds
 * short-lived picture bytes in RAM behind `PictureMemory` so tests stay isolated and nothing touches disk.
 */
export class InMemoryPictureMemory extends PictureMemory implements OnModuleInit, OnModuleDestroy {
  private readonly entries = new Map<string, Entry>();
  private totalBytes = 0;
  private timer?: NodeJS.Timeout;
  private readonly perSession: number;

  constructor(
    private readonly limits: PictureMemoryLimits,
    private readonly now: () => number = () => Date.now(),
  ) {
    super();
    this.perSession = limits.perSession ?? 3;
  }

  onModuleInit(): void {
    this.timer = setInterval(() => this.sweep(), SWEEP_EVERY_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    this.entries.clear();
    this.totalBytes = 0;
  }

  put(sessionId: string, imageId: string, picture: StoredPicture): boolean {
    if (picture.bytes.byteLength > this.limits.maxBytes) return false;
    const key = keyOf(sessionId, imageId);
    this.remove(key);
    this.sweep();
    this.evictWhile(() => this.countOf(sessionId) >= this.perSession, sessionId);
    this.evictWhile(() => this.totalBytes + picture.bytes.byteLength > this.limits.maxBytes);
    this.entries.set(key, {
      sessionId,
      picture,
      expiresAt: this.now() + this.limits.ttlSec * 1000,
    });
    this.totalBytes += picture.bytes.byteLength;
    return true;
  }

  get(sessionId: string, imageId: string): StoredPicture | undefined {
    const key = keyOf(sessionId, imageId);
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.now()) {
      this.remove(key);
      return undefined;
    }
    return entry.picture;
  }

  forgetSession(sessionId: string): void {
    for (const [key, entry] of this.entries) if (entry.sessionId === sessionId) this.remove(key);
  }

  sweep(): number {
    let removed = 0;
    for (const [key, entry] of this.entries) {
      if (entry.expiresAt <= this.now()) {
        this.remove(key);
        removed += 1;
      }
    }
    return removed;
  }

  private countOf(sessionId: string): number {
    let count = 0;
    for (const entry of this.entries.values()) if (entry.sessionId === sessionId) count += 1;
    return count;
  }

  /** Removes the oldest picture (of one session, when given) while `tooMany` holds. */
  private evictWhile(tooMany: () => boolean, sessionId?: string): void {
    while (tooMany()) {
      const oldest = [...this.entries].find(
        ([, entry]) => sessionId === undefined || entry.sessionId === sessionId,
      );
      if (!oldest) return;
      this.remove(oldest[0]);
    }
  }

  private remove(key: string): void {
    const entry = this.entries.get(key);
    if (!entry) return;
    this.totalBytes -= entry.picture.bytes.byteLength;
    this.entries.delete(key);
  }
}

function keyOf(sessionId: string, imageId: string): string {
  return `${sessionId}:${imageId}`;
}
