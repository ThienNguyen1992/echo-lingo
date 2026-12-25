import type {
  ImageStep,
  MessageAuthor,
  MessageErrorCode,
  MessageState,
  SttWord,
} from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import { PrismaService } from './prisma.service';
import type { MessageRecord } from './records';

export interface NewMessage {
  author: MessageAuthor;
  content: string;
  state: MessageState;
  errorCode?: MessageErrorCode | null;
  /** Spoken learner message (feature 004): length of the speech and the recognised words. */
  audioDurationMs?: number | null;
  words?: SttWord[] | null;
  /** Partner message that offered a video (feature 006): the trimmed topic, 1–120 characters. */
  videoOfferTopic?: string | null;
  /** Partner message of an Image talk (feature 007): the step it was in, 1–4. */
  imageStep?: ImageStep | null;
}

/** Tries before giving up when two writers take the same `seq` at once. */
const APPEND_ATTEMPTS = 3;

/** Repository pattern for data-model.md Message (always reached through an owned session). */
export abstract class MessageRepository {
  /** Stores the message as the next `seq` of its session. */
  abstract append(sessionId: string, message: NewMessage): Promise<MessageRecord>;
  /** All messages of a session by `seq`. */
  abstract listBySession(sessionId: string): Promise<MessageRecord[]>;
  /** One message of a session, or null when the session has no such message. */
  abstract findInSession(sessionId: string, messageId: string): Promise<MessageRecord | null>;
  /** The last `limit` messages by `seq`, oldest first (context for the model, FR-004). */
  abstract recent(sessionId: string, limit: number): Promise<MessageRecord[]>;
  /** Sets or clears (null) the recording key of a message (feature 004). */
  abstract setAudioKey(messageId: string, audioKey: string | null): Promise<void>;
  /** Clears the recording key of every message of the learner (after "delete all", FR-025). */
  abstract clearAudioKeysOf(userId: string): Promise<void>;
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
          const { words, ...rest } = message;
          return tx.message.create({
            data: {
              ...rest,
              ...(words ? { words } : {}),
              sessionId,
              seq: (last._max.seq ?? 0) + 1,
            },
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

  async findInSession(sessionId: string, messageId: string): Promise<MessageRecord | null> {
    return (await this.prisma.message.findFirst({
      where: { id: messageId, sessionId },
    })) as MessageRecord | null;
  }

  async recent(sessionId: string, limit: number): Promise<MessageRecord[]> {
    const rows = await this.prisma.message.findMany({
      where: { sessionId },
      orderBy: { seq: 'desc' },
      take: limit,
    });
    return rows.reverse() as MessageRecord[];
  }

  async setAudioKey(messageId: string, audioKey: string | null): Promise<void> {
    await this.prisma.message.update({ where: { id: messageId }, data: { audioKey } });
  }

  async clearAudioKeysOf(userId: string): Promise<void> {
    await this.prisma.message.updateMany({
      where: { audioKey: { not: null }, session: { userId } },
      data: { audioKey: null },
    });
  }
}

/** Prisma P2002 = unique constraint failed. */
function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === 'P2002';
}
