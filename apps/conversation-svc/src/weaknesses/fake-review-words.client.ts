import { ReviewWordsClient } from './review-words.client';

/** ReviewWordsClient without user-svc, for tests: set `available`, read `reads`. */
export class FakeReviewWordsClient extends ReviewWordsClient {
  available: string[] = [];
  /** The learners whose words were read. */
  reads: string[] = [];

  words(userId: string): Promise<string[]> {
    this.reads.push(userId);
    return Promise.resolve([...this.available]);
  }
}
