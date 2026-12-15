import type { EventEnvelope, PronunciationProgress } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import { ProgressRepository } from '../persistence/progress.repository';
import type { RecordOutcome } from '../persistence/progress.repository';

/** Learners are in Vietnam: a "day" starts at midnight there (feature 008 data-model.md). */
export const PROGRESS_TIME_ZONE = 'Asia/Ho_Chi_Minh';

const dayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: PROGRESS_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** `YYYY-MM-DD` of an instant in the learner's time zone. */
export function dayOf(instant: Date): string {
  return dayFormat.format(instant);
}

/** What the pronunciation progress needs from the event stream and the HTTP read. */
@Injectable()
export class ProgressService {
  constructor(private readonly progress: ProgressRepository) {}

  /** A scored attempt: counted once however many times the broker delivers it. */
  record(envelope: EventEnvelope<'pronunciation.assessed'>): Promise<RecordOutcome> {
    const occurredAt = new Date(envelope.occurredAt);
    const { userId, category, overall, accuracy, fluency, prosody } = envelope.payload;
    return this.progress.recordAttempt({
      eventId: envelope.eventId,
      type: envelope.type,
      userId,
      category,
      day: dayOf(occurredAt),
      scores: { overall, accuracy, fluency, prosody },
      occurredAt,
    });
  }

  read(userId: string, now = new Date()): Promise<PronunciationProgress> {
    return this.progress.readProgress(userId, dayOf(now));
  }
}
