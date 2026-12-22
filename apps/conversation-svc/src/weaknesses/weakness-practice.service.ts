import { WEAKNESS_LIMITS } from '@echo-lingo/contracts';
import type { WeaknessProfile } from '@echo-lingo/contracts';
import { Injectable, Logger } from '@nestjs/common';

import { Clock } from '../mc/clock';

import { calculateWeaknesses } from './weakness-calculator';
import { WeaknessHistoryRepository } from './weakness-history.repository';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Facade pattern (https://refactoring.guru/design-patterns/facade): one entry point for the
 * weakness feature. It loads the learner's own history and hands it to the pure calculator; no
 * model is involved, so a model outage never hides the list (FR-010). Phase 3 adds the preview
 * and the start of a practice session here.
 */
@Injectable()
export class WeaknessPracticeService {
  private readonly logger = new Logger(WeaknessPracticeService.name);

  constructor(
    private readonly history: WeaknessHistoryRepository,
    private readonly clock: Clock,
  ) {}

  /** The learner's weaknesses, or the empty state saying how many more sessions are needed. */
  async list(userId: string): Promise<WeaknessProfile> {
    const now = this.clock.now();
    const sessions = await this.history.load(userId, {
      since: new Date(now.getTime() - WEAKNESS_LIMITS.historyDays * DAY_MS),
      take: WEAKNESS_LIMITS.maxHistorySessions,
    });
    const profile = calculateWeaknesses({ sessions, now });
    // Counts only: a learner sentence never reaches a log (FR-028).
    this.logger.log(
      `weaknesses=${profile.weaknesses.length} improved=${profile.improved.length} history=${profile.historySize}`,
    );
    return profile;
  }
}
