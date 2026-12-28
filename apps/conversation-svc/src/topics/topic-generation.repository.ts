/**
 * Repository pattern for data-model.md `topic_generations` (research R8, T054).
 * Records each own-topic draft generation attempt so a sliding 24 h limit applies across retries
 * and failures.
 */
export abstract class TopicGenerationRepository {
  /**
   * Counts the learner's attempts after `since` and records a new one at `at` only when fewer
   * than `limit` exist, as one atomic step per learner (parallel requests cannot exceed the limit,
   * FR-023). When full, nothing is recorded and the oldest attempt in the window is returned.
   */
  abstract tryRecordAttempt(
    userId: string,
    at: Date,
    since: Date,
    limit: number,
  ): Promise<AttemptOutcome>;
}

export type AttemptOutcome = { recorded: true } | { recorded: false; oldest: Date };
