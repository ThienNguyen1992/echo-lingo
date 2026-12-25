import { MC_FEEDBACK_MAX_MISTAKES } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import { MistakeRepository } from '../persistence/mistake.repository';
import type { MistakeRecord, SessionRecord } from '../persistence/records';
import type { StageFeedbackData } from '../prompts/prompt-builder';

/** The practice sentence of the plan holds at most this many characters (`SessionPlan.practice`). */
const PRACTICE_MAX = 500;

/** Ranks the mistakes of a session for the feedback: the ones that matter most come first. */
export function rankMistakes(mistakes: readonly MistakeRecord[]): MistakeRecord[] {
  const open = mistakes.filter((mistake) => mistake.dismissedAt === null);
  const perCategory = new Map<string, number>();
  for (const { category } of open) perCategory.set(category, (perCategory.get(category) ?? 0) + 1);
  return [...open].sort(
    (a, b) =>
      Number(b.changesMeaning) - Number(a.changesMeaning) ||
      (perCategory.get(b.category) ?? 0) - (perCategory.get(a.category) ?? 0) ||
      b.createdAt.getTime() - a.createdAt.getTime() ||
      a.id.localeCompare(b.id),
  );
}

/**
 * What the feedback and the closing may talk about (feature 009, FR-008, research R5): at most
 * `MC_FEEDBACK_MAX_MISTAKES` of the mistakes stored for the session (feature 012), and the corrected
 * sentence of the first one as the one thing to practise. A mistake that was not stored is never
 * returned, so the partner cannot name one the learner did not make. The last learner message may
 * still be under analysis when this is read; its mistakes join the next time.
 */
@Injectable()
export class FeedbackPicker {
  constructor(private readonly mistakes: MistakeRepository) {}

  async pick(session: Pick<SessionRecord, 'id' | 'userId'>): Promise<StageFeedbackData> {
    const ranked = rankMistakes(await this.mistakes.listBySession(session.userId, session.id));
    const practice = ranked.find((mistake) => mistake.corrected.length <= PRACTICE_MAX);
    return {
      mistakes: ranked
        .slice(0, MC_FEEDBACK_MAX_MISTAKES)
        .map(({ wrong, corrected }) => ({ wrong, corrected })),
      practice: practice?.corrected ?? null,
    };
  }
}
