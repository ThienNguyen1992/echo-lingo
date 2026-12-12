/**
 * Repository pattern for data-model.md `topic_generations` (research R8, T054).
 * Records each own-topic draft generation attempt so a sliding 24 h limit applies across retries
 * and failures.
 */
export abstract class TopicGenerationRepository {
  abstract recordAttempt(userId: string, at: Date): Promise<void>;
  /** Timestamps of attempts strictly after `since`, ordered oldest first. */
  abstract recentAttempts(userId: string, since: Date): Promise<Date[]>;
}
