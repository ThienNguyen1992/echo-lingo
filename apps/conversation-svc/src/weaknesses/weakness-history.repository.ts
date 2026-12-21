import { MistakeCategory, WEAKNESS_LIMITS } from '@echo-lingo/contracts';
import type { MistakeKind } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import { PrismaService } from '../persistence/prisma.service';

import type { HistoryCorrection, HistorySession, HistoryWord } from './weakness-calculator';

export interface HistoryQuery {
  since: Date;
  take: number;
  /** Thời điểm bắt đầu của buổi luyện đang xem báo cáo: bỏ qua buổi này và các buổi sau đó (T023). */
  before?: Date;
}

/**
 * Repository pattern (https://refactoring.guru/design-patterns/repository) cho feature 014
 * (research R1, R2). Mọi truy vấn đều lọc theo `userId` của chủ sở hữu, chỉ lấy các buổi đã kết
 * thúc (`ended`) có báo cáo `ready`, không bao giờ đọc chéo dữ liệu người học khác.
 */
export abstract class WeaknessHistoryRepository {
  abstract load(userId: string, query: HistoryQuery): Promise<HistorySession[]>;
}

interface RawCorrection {
  original?: unknown;
  corrected?: unknown;
  explanationVi?: unknown;
  type?: unknown;
  category?: unknown;
}

export function toHistoryCorrections(raw: unknown): HistoryCorrection[] {
  if (!Array.isArray(raw)) return [];
  const items: HistoryCorrection[] = [];
  for (const entry of raw) {
    const parsed = parseCorrection(entry);
    if (parsed) items.push(parsed);
  }
  return items;
}

function parseCorrection(entry: unknown): HistoryCorrection | null {
  if (!entry || typeof entry !== 'object') return null;
  const c = entry as RawCorrection;
  if (!hasRequiredStrings(c)) return null;
  return {
    original: c.original as string,
    corrected: c.corrected as string,
    explanationVi: c.explanationVi as string,
    type: normalizeKind(c.type),
    category: normalizeCategory(c.category),
  };
}

function hasRequiredStrings(c: RawCorrection): boolean {
  return (
    typeof c.original === 'string' &&
    typeof c.corrected === 'string' &&
    typeof c.explanationVi === 'string'
  );
}

function normalizeKind(raw: unknown): MistakeKind {
  return raw === 'wording' || raw === 'pronunciation' ? raw : 'grammar';
}

/** A stored category outside the closed list (an old or damaged report) reads as `other`. */
function normalizeCategory(raw: unknown): MistakeCategory {
  const parsed = MistakeCategory.safeParse(raw);
  return parsed.success ? parsed.data : 'other';
}

function toHistoryWord(m: {
  wrong: string;
  corrected: string;
  explanationVi: string;
  message: { content: string };
}): HistoryWord | null {
  const word = m.wrong.trim().toLowerCase().slice(0, WEAKNESS_LIMITS.maxWordLength);
  if (!word) return null;
  return {
    word,
    said: m.message.content,
    corrected: m.corrected,
    explanationVi: m.explanationVi,
  };
}

/** Adapter pattern: đọc lịch sử điểm yếu trực tiếp qua Prisma trên `conversation_db`. */
@Injectable()
export class PrismaWeaknessHistoryRepository extends WeaknessHistoryRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(userId: string, query: HistoryQuery): Promise<HistorySession[]> {
    const limit = Math.min(Math.max(0, query.take), WEAKNESS_LIMITS.maxHistorySessions);
    if (limit === 0) return [];

    const rows = await this.prisma.session.findMany({
      where: {
        userId,
        status: 'ended',
        startedAt: {
          gte: query.since,
          ...(query.before ? { lt: query.before } : {}),
        },
        report: { is: { status: 'ready' } },
      },
      orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
      take: limit,
      select: {
        id: true,
        startedAt: true,
        report: { select: { corrections: true } },
        mistakes: {
          where: {
            kind: 'pronunciation',
            dismissedAt: null,
            session: { userId },
          },
          orderBy: [{ message: { seq: 'asc' } }, { position: 'asc' }],
          select: {
            wrong: true,
            corrected: true,
            explanationVi: true,
            message: { select: { content: true } },
          },
        },
      },
    });

    return rows.map((row) => ({
      sessionId: row.id,
      startedAt: row.startedAt,
      corrections: toHistoryCorrections(row.report?.corrections),
      words: row.mistakes.map(toHistoryWord).filter((w): w is HistoryWord => w !== null),
    }));
  }
}
