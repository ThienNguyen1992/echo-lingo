import { WEAKNESS_LIMITS } from '@echo-lingo/contracts';

import type { HistoryCorrection, HistorySession, HistoryWord } from './weakness-calculator';
import { WeaknessHistoryRepository } from './weakness-history.repository';
import type { HistoryQuery } from './weakness-history.repository';

export interface FakePronunciationMistake {
  wrong: string;
  said: string;
  corrected: string;
  explanationVi?: string;
  dismissedAt: Date | null;
}

export interface FakeHistoryEntry {
  userId: string;
  sessionId: string;
  status: 'open' | 'ended';
  reportStatus: 'pending' | 'ready' | 'short' | 'unavailable' | null;
  startedAt: Date;
  corrections: HistoryCorrection[];
  pronunciationMistakes?: FakePronunciationMistake[];
}

/** Bản in-memory của `WeaknessHistoryRepository` dùng cho unit test service ở các phase sau. */
export class FakeWeaknessHistoryRepository extends WeaknessHistoryRepository {
  constructor(private readonly entries: FakeHistoryEntry[] = []) {
    super();
  }

  replace(entries: FakeHistoryEntry[]): void {
    this.entries.splice(0, this.entries.length, ...entries);
  }

  load(userId: string, query: HistoryQuery): Promise<HistorySession[]> {
    const limit = Math.min(Math.max(0, query.take), WEAKNESS_LIMITS.maxHistorySessions);
    if (limit === 0) return Promise.resolve([]);

    const filtered = this.entries
      .filter((e) => e.userId === userId)
      .filter((e) => e.status === 'ended' && e.reportStatus === 'ready')
      .filter((e) => e.startedAt.getTime() >= query.since.getTime())
      .filter((e) => !query.before || e.startedAt.getTime() < query.before.getTime())
      .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())
      .slice(0, limit)
      .map((e) => ({
        sessionId: e.sessionId,
        startedAt: e.startedAt,
        corrections: e.corrections.map((c) => ({ ...c })),
        words: (e.pronunciationMistakes ?? [])
          .filter((m) => m.dismissedAt === null)
          .map(toWord)
          .filter((w): w is HistoryWord => w !== null),
      }));

    return Promise.resolve(filtered);
  }
}

function toWord(m: FakePronunciationMistake): HistoryWord | null {
  const word = m.wrong.trim().toLowerCase().slice(0, WEAKNESS_LIMITS.maxWordLength);
  if (!word) return null;
  return {
    word,
    said: m.said,
    corrected: m.corrected,
    ...(m.explanationVi !== undefined ? { explanationVi: m.explanationVi } : {}),
  };
}
