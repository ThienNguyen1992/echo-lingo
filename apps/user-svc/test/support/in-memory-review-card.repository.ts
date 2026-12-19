import { randomUUID } from 'node:crypto';

import type { ReviewItem } from '@echo-lingo/contracts';

import type {
  ApplyRatingInput,
  ApplyRatingOutcome,
  CreateMissingResult,
  RetentionStats,
  ReviewCardRecord,
  ReviewCounts,
  ReviewLogRecord,
} from '../../src/review/review-card.repository';
import { ReviewCardRepository } from '../../src/review/review-card.repository';
import type { CardMemoryState } from '../../src/review/review-scheduler';

import type { InMemoryStore } from './in-memory-repositories';

function cloneCard(card: ReviewCardRecord): ReviewCardRecord {
  return {
    ...card,
    due: new Date(card.due.getTime()),
    lastReview: card.lastReview ? new Date(card.lastReview.getTime()) : null,
    removedAt: card.removedAt ? new Date(card.removedAt.getTime()) : null,
    createdAt: new Date(card.createdAt.getTime()),
  };
}

function toMemory(card: ReviewCardRecord): CardMemoryState {
  return {
    state: card.state,
    due: new Date(card.due.getTime()),
    stability: card.stability,
    difficulty: card.difficulty,
    scheduledDays: card.scheduledDays,
    learningSteps: card.learningSteps,
    reps: card.reps,
    lapses: card.lapses,
    lastReview: card.lastReview ? new Date(card.lastReview.getTime()) : null,
  };
}

/** In-memory adapter matching `PrismaReviewCardRepository` rules for fast deterministic tests. */
export class InMemoryReviewCardRepository extends ReviewCardRepository {
  constructor(private readonly store: InMemoryStore) {
    super();
  }

  createMissing(
    eventId: string,
    userId: string,
    sourceSessionId: string,
    items: readonly ReviewItem[],
    now = new Date(),
  ): Promise<CreateMissingResult> {
    if (this.store.processedEvents.has(eventId)) {
      return Promise.resolve({ outcome: 'duplicate', createdCount: 0 });
    }
    if (!this.store.users.has(userId)) {
      return Promise.resolve({ outcome: 'skipped', createdCount: 0 });
    }
    this.store.processedEvents.add(eventId);
    let createdCount = 0;
    for (const item of items) {
      const exists = this.store.reviewCards.some(
        (c) => c.userId === userId && c.itemKey === item.itemKey,
      );
      if (exists) continue;
      this.store.reviewCards.push({
        id: randomUUID(),
        userId,
        itemKey: item.itemKey,
        kind: item.kind,
        itemGroup: item.group,
        prompt: item.prompt,
        answer: item.answer,
        example: item.example ?? null,
        sourceSessionId,
        state: 0,
        due: new Date(now.getTime()),
        stability: 0,
        difficulty: 0,
        scheduledDays: 0,
        learningSteps: 0,
        reps: 0,
        lapses: 0,
        lastReview: null,
        removedAt: null,
        createdAt: new Date(now.getTime()),
      });
      createdCount += 1;
    }
    return Promise.resolve({ outcome: 'created', createdCount });
  }

  findDue(userId: string, now: Date, limit: number): Promise<ReviewCardRecord[]> {
    if (limit <= 0) return Promise.resolve([]);
    const list = this.store.reviewCards
      .filter((c) => c.userId === userId && !c.removedAt && c.state !== 0 && c.due <= now)
      .sort(
        (a, b) =>
          a.due.getTime() - b.due.getTime() || a.createdAt.getTime() - b.createdAt.getTime(),
      )
      .slice(0, limit)
      .map(cloneCard);
    return Promise.resolve(list);
  }

  findNew(userId: string, limit: number): Promise<ReviewCardRecord[]> {
    if (limit <= 0) return Promise.resolve([]);
    const list = this.store.reviewCards
      .filter((c) => c.userId === userId && !c.removedAt && c.state === 0)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .slice(0, limit)
      .map(cloneCard);
    return Promise.resolve(list);
  }

  counts(userId: string, now: Date): Promise<ReviewCounts> {
    const active = this.store.reviewCards.filter((c) => c.userId === userId && !c.removedAt);
    const dueNow = active.filter((c) => c.state !== 0 && c.due <= now).length;
    const newCards = active.filter((c) => c.state === 0).length;
    const future = active
      .filter((c) => c.due > now)
      .sort((a, b) => a.due.getTime() - b.due.getTime());
    return Promise.resolve({
      dueNow,
      newCards,
      total: active.length,
      nextDue: future[0] ? new Date(future[0].due.getTime()) : null,
    });
  }

  applyRating(input: ApplyRatingInput): Promise<ApplyRatingOutcome> {
    const index = this.store.reviewCards.findIndex(
      (c) => c.id === input.cardId && c.userId === input.userId && !c.removedAt,
    );
    if (index === -1) return Promise.resolve({ outcome: 'missing' });
    const current = this.store.reviewCards[index];
    if (!current) return Promise.resolve({ outcome: 'missing' });
    if (current.reps !== input.expectedReps) {
      return Promise.resolve({ outcome: 'conflict', card: cloneCard(current) });
    }
    const next = input.schedule(toMemory(current));
    const updated: ReviewCardRecord = { ...current, ...next };
    this.store.reviewCards[index] = updated;
    const log: ReviewLogRecord = {
      id: randomUUID(),
      cardId: current.id,
      userId: input.userId,
      rating: input.rating,
      stateBefore: current.state,
      dueBefore: new Date(current.due.getTime()),
      matched: input.matched,
      stabilityAfter: next.stability,
      difficultyAfter: next.difficulty,
      scheduledDaysAfter: next.scheduledDays,
      reviewedAt: new Date(input.now.getTime()),
    };
    this.store.reviewLogs.push(log);
    return Promise.resolve({ outcome: 'applied', card: cloneCard(updated) });
  }

  softRemove(userId: string, cardId: string, now = new Date()): Promise<boolean> {
    const found = this.store.reviewCards.find((c) => c.id === cardId && c.userId === userId);
    if (!found) return Promise.resolve(false);
    found.removedAt ??= new Date(now.getTime());
    return Promise.resolve(true);
  }

  retentionSince(userId: string, since: Date): Promise<RetentionStats> {
    const logs = this.store.reviewLogs.filter((l) => l.userId === userId && l.reviewedAt >= since);
    return Promise.resolve({
      total: logs.length,
      passed: logs.filter((l) => l.rating > 1).length,
    });
  }

  newShownSince(userId: string, since: Date): Promise<number> {
    return Promise.resolve(
      this.store.reviewLogs.filter(
        (l) => l.userId === userId && l.stateBefore === 0 && l.reviewedAt >= since,
      ).length,
    );
  }

  reviewedSince(userId: string, since: Date): Promise<number> {
    return Promise.resolve(
      this.store.reviewLogs.filter((l) => l.userId === userId && l.reviewedAt >= since).length,
    );
  }
}
