import { CustomAssessmentResult } from '@echo-lingo/contracts';

import { PronunciationClient } from '../../src/pronunciation/pronunciation.client';
import type { StoredRecording } from '../../src/recordings/recording-storage';

type Rating = CustomAssessmentResult['words'][number]['rating'];

/** A clear, matching recording: `[word, rating, score]`, a good word when only the word is given. */
export function scored(
  overall: number,
  words: [word: string, rating?: Rating, score?: number][],
  rest: Partial<CustomAssessmentResult> = {},
): CustomAssessmentResult {
  return CustomAssessmentResult.parse({
    sentenceId: 'custom',
    quality: 'ok',
    reasons: [],
    overall,
    accuracy: overall,
    fluency: overall,
    prosody: overall,
    words: words.map(([text, rating = 'good', score = 95], index) => ({
      index,
      text,
      rating,
      score,
      expected: 'ipa',
    })),
    matchesSentence: true,
    ...rest,
  });
}

/** Answers by sentence; null (no score) for any other. */
export class FakePronunciationClient extends PronunciationClient {
  readonly answers = new Map<string, CustomAssessmentResult>();
  readonly texts: string[] = [];
  /** What the learner really said, by recognised text; any other text was said in full. */
  readonly said = new Map<string, string>();

  assess(_userId: string, _recording: StoredRecording, text: string) {
    this.texts.push(text);
    return Promise.resolve(this.answers.get(text) ?? null);
  }

  asSaid(_userId: string, _recording: unknown, text: string) {
    this.texts.push(text);
    return Promise.resolve(this.said.get(text) ?? text);
  }
}
