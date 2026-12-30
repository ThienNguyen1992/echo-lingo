import {
  CUSTOM_SENTENCE_MAX_LENGTH,
  DEFAULT_CORRECTION_MODE,
  MAX_MISTAKES_PER_MESSAGE,
} from '@echo-lingo/contracts';
import { Injectable, Logger } from '@nestjs/common';

import { hasVietnameseLetters } from '../common/vietnamese';
import { MessageRepository } from '../persistence/message.repository';
import { MistakeRepository } from '../persistence/mistake.repository';
import type { NewMistake } from '../persistence/mistake.repository';
import type { MessageRecord, SessionRecord } from '../persistence/records';
import { PronunciationClient } from '../pronunciation/pronunciation.client';
import { RecordingStorage } from '../recordings/recording-storage';

import { unclearWords } from './unclear-words';
import type { UnclearWord } from './unclear-words';

/** The latest recordings that are scored, and the words kept of them, for one report. */
export const MAX_SCORED_TURNS = 12;
export const MAX_UNCLEAR_WORDS = 5;
/** The scorer refuses longer recordings. */
const MAX_RECORDING_MS = 30_000;
/** Time for all turns together: the report must not wait longer for this extra. */
const BUDGET_MS = 25_000;

/**
 * Pronunciation part of a report: scores the learner's kept recordings once the session is over, so
 * the talk never waits for it, and saves the words said wrongly as mistakes of the kind
 * `pronunciation`. The report, the review cards and the weakness list all read them from there. It
 * never throws: without recordings or without the scorer the report just has no such words.
 */
@Injectable()
export class SpokenTurnsChecker {
  private readonly logger = new Logger(SpokenTurnsChecker.name);

  constructor(
    private readonly messages: MessageRepository,
    private readonly mistakes: MistakeRepository,
    private readonly recordings: RecordingStorage,
    private readonly scorer: PronunciationClient,
  ) {}

  /** The overall score of each turn that could be scored. */
  async check(session: Pick<SessionRecord, 'id' | 'userId'>): Promise<number[]> {
    const scores: number[] = [];
    try {
      const budget = AbortSignal.timeout(BUDGET_MS);
      const turns = (await this.messages.listBySession(session.id)).filter(canBeScored);
      const found: { turn: MessageRecord; unclear: UnclearWord }[] = [];
      // One after the other: the scorer works on one recording at a time.
      for (const turn of turns.slice(-MAX_SCORED_TURNS)) {
        if (budget.aborted) break;
        const recording = await this.recordings.get(turn.audioKey);
        if (!recording) continue;
        const text = turn.content.trim();
        const result = await this.scorer.assess(session.userId, recording, text, budget);
        if (!result?.matchesSentence || result.overall === null) continue;
        scores.push(result.overall);
        found.push(...unclearWords(result).map((unclear) => ({ turn, unclear })));
      }
      await this.mistakes.saveAll(toMistakes(session.id, found));
      this.logger.log(`scored ${scores.length} recordings of ${turns.length}`);
    } catch (error) {
      // Only the kind of failure: the error text may carry the recording's key.
      const kind = error instanceof Error ? error.name : typeof error;
      this.logger.warn(`pronunciation left out of the report: ${kind}`);
    }
    return scores;
  }
}

function canBeScored(m: MessageRecord): m is MessageRecord & { audioKey: string } {
  return (
    m.author === 'learner' &&
    m.state !== 'failed' &&
    m.audioKey !== null &&
    (m.audioDurationMs ?? 0) <= MAX_RECORDING_MS &&
    m.content.trim().length <= CUSTOM_SENTENCE_MAX_LENGTH &&
    // The scorer knows English sounds only.
    !hasVietnameseLetters(m.content)
  );
}

/**
 * The least clear words, each once. The position (after those of the turn's text mistakes) follows the
 * word's place in the sentence, so scoring again for "Try again" saves nothing twice.
 */
function toMistakes(
  sessionId: string,
  found: { turn: MessageRecord; unclear: UnclearWord }[],
): NewMistake[] {
  const worst = new Map<string, NewMistake>();
  const sorted = found.toSorted((a, b) => a.unclear.score - b.unclear.score);
  for (const { turn, unclear } of sorted) {
    if (worst.has(unclear.word) || worst.size === MAX_UNCLEAR_WORDS) continue;
    worst.set(unclear.word, {
      sessionId,
      messageId: turn.id,
      position: MAX_MISTAKES_PER_MESSAGE + unclear.index,
      kind: 'pronunciation',
      category: 'other',
      changesMeaning: false,
      wrong: unclear.word,
      corrected: unclear.word,
      natural: turn.content.trim(),
      explanationVi: unclear.explanationVi,
      // The scoring does not depend on the mode, but the column needs one.
      mode: DEFAULT_CORRECTION_MODE,
      cardShown: false,
    });
  }
  return [...worst.values()];
}
