import { ERROR_CODES, Uuid } from '@echo-lingo/contracts';
import type { Mistake, MistakeList } from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { Injectable } from '@nestjs/common';

import { Clock } from '../mc/clock';
import { MessageRepository } from '../persistence/message.repository';
import { MistakeRepository } from '../persistence/mistake.repository';
import type { MistakeRecord } from '../persistence/records';

import { toCorrection } from './session-view';
import { SessionsService } from './sessions.service';

const notFound = () => new ApiException(404, ERROR_CODES.NOT_FOUND, 'Mistake not found');

/** Feature 012 (FR-019, FR-020, FR-021): the mistakes saved for a session, and "not a mistake". */
@Injectable()
export class MistakesService {
  constructor(
    private readonly sessions: SessionsService,
    private readonly messages: MessageRepository,
    private readonly mistakes: MistakeRepository,
    private readonly clock: Clock,
  ) {}

  /** Every mistake of the learner's session in every mode, by message then position. */
  async list(userId: string, sessionId: string): Promise<MistakeList> {
    const session = await this.sessions.requireOwned(userId, sessionId);
    const [rows, messages] = await Promise.all([
      this.mistakes.listBySession(userId, session.id),
      this.messages.listBySession(session.id),
    ]);
    const said = new Map(messages.map((message) => [message.id, message.content]));
    return {
      sessionId: session.id,
      mistakes: rows.map((row) => toMistake(row, said.get(row.messageId) ?? '')),
    };
  }

  /**
   * The learner says "this is not a mistake": it is greyed in the list and no longer counts as
   * "the same kind again". The first time stays; asking again changes nothing. 404 when the
   * mistake is not in this learner's session.
   */
  async dismiss(userId: string, sessionId: string, mistakeId: string): Promise<void> {
    await this.sessions.requireOwned(userId, sessionId);
    if (!Uuid.safeParse(mistakeId).success) throw notFound();
    const now = this.clock.now();
    const found = await this.mistakes.dismiss(userId, sessionId, mistakeId, now);
    if (!found) throw notFound();
  }
}

function toMistake(row: MistakeRecord, said: string): Mistake {
  return {
    ...toCorrection(row, said),
    changesMeaning: row.changesMeaning,
    cardShown: row.cardShown,
    mode: row.mode,
    createdAt: row.createdAt.toISOString(),
  };
}
