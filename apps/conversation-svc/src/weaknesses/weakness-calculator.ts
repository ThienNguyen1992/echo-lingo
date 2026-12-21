import type {
  ImprovedWeakness,
  MistakeCategory,
  MistakeKind,
  Weakness,
  WeaknessExample,
  WeaknessKey,
  WeaknessListKey,
  WeaknessProfile,
  WeaknessTrend,
} from '@echo-lingo/contracts';
import { WEAKNESS_LIMITS, WEAKNESS_NAMES_VI } from '@echo-lingo/contracts';

/** Một lỗi ngữ pháp/từ vựng đọc từ cột `session_reports.corrections` của báo cáo `ready`. */
export interface HistoryCorrection {
  original: string;
  corrected: string;
  explanationVi: string;
  type: MistakeKind;
  category: MistakeCategory;
}

/** Một lỗi phát âm chưa bị gạt từ bảng `mistakes` kèm câu nói gốc của người học. */
export interface HistoryWord {
  word: string;
  said: string;
  corrected: string;
  explanationVi?: string;
}

/** Một buổi học `ended` có báo cáo `ready` trong cửa sổ lịch sử (mới nhất đứng trước). */
export interface HistorySession {
  sessionId: string;
  startedAt: Date;
  corrections: HistoryCorrection[];
  words: HistoryWord[];
}

interface RawOccurrence {
  key: WeaknessListKey;
  nameVi: string;
  kind: MistakeKind;
  example: WeaknessExample;
}

interface Bucket {
  key: WeaknessListKey;
  nameVi: string;
  counts: number[];
  kindCounts: Record<MistakeKind, number>;
  examplesBySession: Map<number, WeaknessExample[]>;
  sessionIndices: number[];
  newestIndex: number;
  lastSeenAt: Date;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * T004–T005 (research R3): hàm thuần tính danh sách điểm yếu, xu hướng và mục đã cải thiện từ
 * lịch sử tối đa 20 buổi đã kết thúc trong 30 ngày gần nhất (không I/O, không đọc đồng hồ ngoài `now`).
 */
export function calculateWeaknesses({
  sessions,
  now,
}: {
  sessions: HistorySession[];
  now: Date;
}): WeaknessProfile {
  const history = selectWindow(sessions, now);
  const historySize = history.length;
  if (historySize < WEAKNESS_LIMITS.minHistorySessions) {
    return {
      status: 'not_enough',
      historySize,
      needed: WEAKNESS_LIMITS.minHistorySessions - historySize,
      weaknesses: [],
      improved: [],
    };
  }

  const buckets = collectBuckets(history);
  const weaknesses = pickWeaknesses(buckets, historySize);
  const improved = pickImproved(buckets, historySize);
  return { status: 'ok', historySize, needed: 0, weaknesses, improved };
}

function selectWindow(sessions: HistorySession[], now: Date): HistorySession[] {
  const cutoff = now.getTime() - WEAKNESS_LIMITS.historyDays * DAY_MS;
  return sessions
    .filter((s) => s.startedAt.getTime() >= cutoff)
    .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())
    .slice(0, WEAKNESS_LIMITS.maxHistorySessions);
}

function collectBuckets(history: HistorySession[]): Bucket[] {
  const byKey = new Map<string, Bucket>();
  for (let index = 0; index < history.length; index++) {
    const session = history[index] as HistorySession;
    for (const item of extractOccurrences(session)) {
      recordOccurrence(byKey, item, index, session.startedAt, history.length);
    }
  }
  return [...byKey.values()];
}

function extractOccurrences(session: HistorySession): RawOccurrence[] {
  const items: RawOccurrence[] = [];
  for (const c of session.corrections) {
    if (c.category === 'other') continue;
    items.push({
      key: `cat:${c.category}` as WeaknessListKey,
      nameVi: WEAKNESS_NAMES_VI[c.category as WeaknessKey],
      kind: c.type,
      example: { said: c.original, corrected: c.corrected, explanationVi: c.explanationVi },
    });
  }
  for (const w of session.words) {
    const normalized = normalizeWord(w.word);
    if (!normalized) continue;
    items.push({
      key: `pron:${normalized}` as WeaknessListKey,
      nameVi: `Phát âm từ "${normalized}"`,
      kind: 'pronunciation',
      example: {
        said: w.said,
        corrected: w.corrected,
        explanationVi: w.explanationVi ?? `Cần chú ý phát âm lại từ "${normalized}".`,
      },
    });
  }
  return items;
}

function normalizeWord(raw: string): string | null {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed.length > WEAKNESS_LIMITS.maxWordLength) return null;
  return trimmed;
}

function recordOccurrence(
  byKey: Map<string, Bucket>,
  item: RawOccurrence,
  sessionIndex: number,
  startedAt: Date,
  historySize: number,
): void {
  let bucket = byKey.get(item.key);
  if (!bucket) {
    bucket = {
      key: item.key,
      nameVi: item.nameVi,
      counts: Array.from({ length: historySize }, () => 0),
      kindCounts: { grammar: 0, wording: 0, pronunciation: 0 },
      examplesBySession: new Map(),
      sessionIndices: [],
      newestIndex: sessionIndex,
      lastSeenAt: startedAt,
    };
    byKey.set(item.key, bucket);
  }
  bucket.counts[sessionIndex] = (bucket.counts[sessionIndex] ?? 0) + 1;
  bucket.kindCounts[item.kind] += 1;
  const sessionExamples = bucket.examplesBySession.get(sessionIndex);
  if (!sessionExamples) {
    bucket.sessionIndices.push(sessionIndex);
    bucket.examplesBySession.set(sessionIndex, [item.example]);
  } else {
    sessionExamples.push(item.example);
  }
}

/** Đủ điều kiện thành điểm yếu khi xuất hiện ở ≥ 3 buổi hoặc cả 2 buổi mới nhất của cửa sổ. */
function qualifiesOver(indices: number[], windowSize: number): boolean {
  if (indices.length >= WEAKNESS_LIMITS.qualifySessions) return true;
  return (
    windowSize >= WEAKNESS_LIMITS.qualifyRecentSessions && indices[0] === 0 && indices[1] === 1
  );
}

interface RankItem {
  count: number;
  lastSeenAt: Date;
  newestIndex: number;
  key: string;
}

/** Most sessions first, then the most recent, then the earlier newest index, then the key. */
function compareRank(a: RankItem, b: RankItem): number {
  if (a.count !== b.count) return b.count - a.count;
  const timeDiff = b.lastSeenAt.getTime() - a.lastSeenAt.getTime();
  if (timeDiff !== 0) return timeDiff;
  if (a.newestIndex !== b.newestIndex) return a.newestIndex - b.newestIndex;
  return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
}

const rankOfBucket = (b: Bucket): RankItem => ({
  count: b.sessionIndices.length,
  lastSeenAt: b.lastSeenAt,
  newestIndex: b.newestIndex,
  key: b.key,
});

function isInactiveInNewest5(bucket: Bucket, historySize: number): boolean {
  return (
    historySize >= WEAKNESS_LIMITS.minHistoryForImproved &&
    bucket.newestIndex >= WEAKNESS_LIMITS.improvedRecentSessions
  );
}

function pickWeaknesses(buckets: Bucket[], historySize: number): Weakness[] {
  return buckets
    .filter(
      (b) => !isInactiveInNewest5(b, historySize) && qualifiesOver(b.sessionIndices, historySize),
    )
    .sort((a, b) => compareRank(rankOfBucket(a), rankOfBucket(b)))
    .slice(0, WEAKNESS_LIMITS.maxWeaknesses)
    .map((b) => ({
      key: b.key,
      kind: dominantKind(b.kindCounts),
      nameVi: b.nameVi,
      sessionCount: b.sessionIndices.length,
      historySize,
      lastSeenAt: b.lastSeenAt.toISOString(),
      trend: computeTrend(b.counts, historySize),
      examples: pickEvidence(b.examplesBySession),
    }));
}

function dominantKind(counts: Record<MistakeKind, number>): MistakeKind {
  if (counts.pronunciation > counts.grammar && counts.pronunciation > counts.wording) {
    return 'pronunciation';
  }
  return counts.wording > counts.grammar ? 'wording' : 'grammar';
}

/** So sánh trung bình lỗi của 3 buổi mới nhất với phần còn lại (chênh ≥ 1 mới đổi xu hướng). */
function computeTrend(counts: number[], historySize: number): WeaknessTrend {
  const recentSpan = WEAKNESS_LIMITS.recentTrendSessions;
  if (historySize < recentSpan + 1) return 'same';
  const recentSum = (counts[0] ?? 0) + (counts[1] ?? 0) + (counts[2] ?? 0);
  const olderSpan = historySize - recentSpan;
  let olderSum = 0;
  for (let i = recentSpan; i < historySize; i++) olderSum += counts[i] ?? 0;

  // Nhân chéo số nguyên để tránh sai số dấu phẩy động (vd. 8/3 - 5/3).
  const scaledDiff = olderSum * recentSpan - recentSum * olderSpan;
  const threshold = recentSpan * olderSpan;
  if (scaledDiff >= threshold) return 'better';
  if (-scaledDiff >= threshold) return 'worse';
  return 'same';
}

function pickEvidence(examplesBySession: Map<number, WeaknessExample[]>): WeaknessExample[] {
  const picked: WeaknessExample[] = [];
  for (const list of examplesBySession.values()) {
    const first = list[0];
    if (first) picked.push(first);
    if (picked.length === WEAKNESS_LIMITS.maxExamples) return picked;
  }
  for (const list of examplesBySession.values()) {
    for (let i = 1; i < list.length; i++) {
      const extra = list[i];
      if (extra) picked.push(extra);
      if (picked.length === WEAKNESS_LIMITS.maxExamples) return picked;
    }
  }
  return picked;
}

function pickImproved(buckets: Bucket[], historySize: number): ImprovedWeakness[] {
  if (historySize < WEAKNESS_LIMITS.minHistoryForImproved) return [];
  const skip = WEAKNESS_LIMITS.improvedRecentSessions;
  const olderSize = historySize - skip;
  const candidates: Array<ImprovedWeakness & { newestIndex: number; lastSeenAt: Date }> = [];

  for (const b of buckets) {
    if (b.newestIndex < skip) continue;
    const shifted = b.sessionIndices.map((idx) => idx - skip);
    if (!qualifiesOver(shifted, olderSize)) continue;
    candidates.push({
      key: b.key,
      nameVi: b.nameVi,
      sessionCount: shifted.length,
      newestIndex: b.newestIndex,
      lastSeenAt: b.lastSeenAt,
    });
  }

  const rankOfCandidate = (c: (typeof candidates)[number]): RankItem => ({
    count: c.sessionCount,
    lastSeenAt: c.lastSeenAt,
    newestIndex: c.newestIndex,
    key: c.key,
  });
  candidates.sort((a, b) => compareRank(rankOfCandidate(a), rankOfCandidate(b)));
  return candidates
    .slice(0, WEAKNESS_LIMITS.maxImproved)
    .map(({ key, nameVi, sessionCount }) => ({ key, nameVi, sessionCount }));
}
