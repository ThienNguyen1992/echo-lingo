import type {
  EventEnvelope,
  PronunciationProgress,
  PronunciationSounds,
  PronunciationSoundStat,
} from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import { ProgressRepository } from '../persistence/progress.repository';
import type { RecordOutcome, SoundHistory } from '../persistence/progress.repository';

import type { LearnerProgress } from './progress.dto';
import { PROGRESS_TIME_ZONE, dayOf } from './vietnam-day';

export { PROGRESS_TIME_ZONE, dayOf };

/** One sound's history as counts: how often right, and the three sounds most often heard instead. */
export function summariseSound({ phone, recent }: SoundHistory): PronunciationSoundStat {
  const heard = new Map<string, number>();
  for (const outcome of recent) {
    if (outcome !== '=') heard.set(outcome, (heard.get(outcome) ?? 0) + 1);
  }
  return {
    phone,
    total: recent.length,
    correct: recent.filter((outcome) => outcome === '=').length,
    confusions: [...heard]
      .sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1))
      .slice(0, 3)
      .map(([sound, count]) => ({ heard: sound, count })),
  };
}

/** What the pronunciation progress needs from the event stream and the HTTP read. */
@Injectable()
export class ProgressService {
  constructor(private readonly progress: ProgressRepository) {}

  /** A scored attempt: counted once however many times the broker delivers it. */
  record(envelope: EventEnvelope<'pronunciation.assessed'>): Promise<RecordOutcome> {
    const occurredAt = new Date(envelope.occurredAt);
    const { userId, category, overall, accuracy, fluency, prosody, sounds } = envelope.payload;
    return this.progress.recordAttempt({
      eventId: envelope.eventId,
      type: envelope.type,
      userId,
      category,
      day: dayOf(occurredAt),
      scores: { overall, accuracy, fluency, prosody },
      occurredAt,
      ...(sounds && { sounds }),
    });
  }

  /** A finished session: adds minutes and increments daily count once per event id. */
  recordSession(envelope: EventEnvelope<'session.ended'>): Promise<RecordOutcome> {
    const occurredAt = new Date(envelope.occurredAt);
    const { userId, sessionId, durationSec, turnCount } = envelope.payload;
    return this.progress.recordSession({
      eventId: envelope.eventId,
      type: envelope.type,
      userId,
      sessionId,
      day: dayOf(occurredAt),
      minutes: Math.max(0, durationSec) / 60,
      durationSec: Math.max(0, durationSec),
      turnCount: Math.max(0, turnCount),
    });
  }

  /** A ready session report: updates duration-weighted WPM once per event id. */
  recordReport(envelope: EventEnvelope<'session.report_ready'>): Promise<RecordOutcome> {
    const occurredAt = new Date(envelope.occurredAt);
    const { userId, sessionId, wpm } = envelope.payload;
    return this.progress.recordReport({
      eventId: envelope.eventId,
      type: envelope.type,
      userId,
      sessionId,
      wpm,
      day: dayOf(occurredAt),
    });
  }

  read(userId: string, now = new Date()): Promise<PronunciationProgress> {
    return this.progress.readProgress(userId, dayOf(now));
  }

  async readSounds(userId: string): Promise<PronunciationSounds> {
    const histories = await this.progress.readSounds(userId);
    return { sounds: histories.filter((h) => h.recent.length > 0).map(summariseSound) };
  }

  readOverview(userId: string, days: 7 | 30, now = new Date()): Promise<LearnerProgress> {
    return this.progress.readProgressOverview(userId, dayOf(now), days);
  }
}
