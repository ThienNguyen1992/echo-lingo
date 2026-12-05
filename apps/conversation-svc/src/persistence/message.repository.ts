import type { MessageAuthor, MessageErrorCode, MessageState } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import { PrismaService } from './prisma.service';
import type { MessageRecord } from './records';

export interface NewMessage {
  author: MessageAuthor;
  content: string;
  state: MessageState;
  errorCode?: MessageErrorCode | null;
}

/** Tries before giving up when two writers take the same `seq` at once. */
const APPEND_ATTEMPTS = 3;

/** Repository pattern for data-model.md Message (always reached through an owned session). */
export abstract class MessageRepository {
  /** Stores the message as the next `seq` of its session. */
  abstract append(sessionId: string, message: NewMessage): Promise<MessageRecord>;
  /** All messages of a session by `seq`. */
  abstract listBySession(sessionId: string): Promise<MessageRecord[]>;
  /** The last `limit` messages by `seq`, oldest first (context for the model, FR-004). */
  abstract recent(sessionId: string, limit: number): Promise<MessageRecord[]>;
}

/** Adapter pattern: MessageRepository on the Prisma client. */
@Injectable()
export class PrismaMessageRepository extends MessageRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async append(sessionId: string, message: NewMessage): Promise<MessageRecord> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return (await this.prisma.$transaction(async (tx) => {
          const last = await tx.message.aggregate({ where: { sessionId }, _max: { seq: true } });
          return tx.message.create({
            data: { ...message, sessionId, seq: (last._max.seq ?? 0) + 1 },
          });
        })) as MessageRecord;
      } catch (error) {
        // Unique (session_id, seq): another message took this seq first — take the next one.
        if (!isUniqueViolation(error) || attempt >= APPEND_ATTEMPTS) throw error;
      }
    }
  }

  async listBySession(sessionId: string): Promise<MessageRecord[]> {
    return (await this.prisma.message.findMany({
      where: { sessionId },
      orderBy: { seq: 'asc' },
    })) as MessageRecord[];
  }

  async recent(sessionId: string, limit: number): Promise<MessageRecord[]> {
    const rows = await this.prisma.message.findMany({
      where: { sessionId },
      orderBy: { seq: 'desc' },
      take: limit,
    });
    return rows.reverse() as MessageRecord[];
  }
}

/** Prisma P2002 = unique constraint failed. */
function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === 'P2002';
}
