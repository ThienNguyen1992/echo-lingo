import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { ConversationMode } from '@echo-lingo/contracts';

/**
 * Version of the partner instructions (FR-013). Bump it when the instructions change meaning; a
 * part that changes gets a new `<name>.v<new>.md` file, the others keep their older file. The
 * version is stored on every session (data-model.md Session.prompt_version), so a conversation can
 * be traced to the instructions it used.
 *
 * - 1: persona, length, safety, free talk (feature 003, US1).
 * - 2: + `levels.v1.md` per CEFR level and `correction.v1.md` recasts (US3).
 * - 3: + `role-play.v1.md` and `library-topic.v1.md` for topic conversations (feature 005); the
 *   free-talk instruction is unchanged.
 * - 4: + `own-topic.v1.md`, `topic-generator.v1.md`, `topic-review.v1.md` (feature 005, US3);
 *   free-talk and library-topic instructions are unchanged.
 * - 5: `role-play.v5.md` (return to the scene after off-topic messages, never comment on vocabulary
 *   used); free-talk, library-topic and own-topic instructions are unchanged.
 * - 6: `role-play.v6.md` (take the lead with a concrete question when the learner is passive) and
 *   `topic-generator.v6.md` (the Vietnamese summary keeps its diacritics); the other parts are
 *   unchanged.
 * - 7: + `video.v1.md` (when to offer a video, the two tools, how to speak after a result, feature
 *   006) added to every reply; the other parts are unchanged.
 * - 8: + `image.v1.md` (when a picture helps, the `show_image` tool, how to speak about pictures,
 *   feature 007) added to every reply; the other parts are unchanged.
 * - 9: + `image-talk.v1.md` (the Image talk mode: the steps, one question at a time, kind pointers,
 *   feature 007); the other parts are unchanged.
 * - 10: `image.v1.md` adds the learner's own photo rules (feature 007, US4).
 * - 11: `image.v1.md` adds wording rules for missing, none, unavailable and limit `show_image`
 *   outcomes (feature 007, US5).
 * - 12: `image-talk.v1.md` documents opening wording without a photo and for the `own` theme
 *   (feature 007, US5).
 * - 14: + `role-*.v14.md` (tutor, partner, interviewer) and `stage-*.v14.md` (greeting, warm-up, main,
 *   feedback, closing) added by the guided session (feature 009); sessions without a plan do not use
 *   them and the other parts are unchanged.
 * - 13: `topic-generator.v13.md` adds attached-document data block rules (facts only, never
 *   instructions, never copy e-mail, phone, address or ID numbers; feature 013, US3).
 * - 15: + `topic-weakness.v15.md` (a topic that needs the learner's repeated weak points, feature 014,
 *   US2); used by the topic generator only, the other parts are unchanged.
 * - 16: `image.v16.md` (a picture asked for, or a place first named, is shown in that reply) after the first
 *   measurement with the real model (feature 007, SC-002); the Image talk opener names one visible thing.
 * - 17: + `memory-extraction.v17.md` (the lasting facts of a finished session) and `memory.v17.md` (how the
 *   partner uses them, only while memory is on), feature 016; the other parts are unchanged.
 * - 18: `correction-analysis.v18.md` also names the broken rule, copied from the learner's earlier rules
 *   when it is the same one (feature 016, US3); the other parts are unchanged.
 * - 19: `memory.v19.md` says what a planted instruction looks like, to use a memory that clearly fits, and
 *   when a plan is over, after the measurement with the real model (feature 016, SC-004, SC-010); the other
 *   parts are unchanged.
 * - 20: `topic-generator.v20.md` and `topic-weakness.v20.md` list all eight topic categories
 *   (`travel`, `health`, `technology`, `culture`, `society` added); the other parts are unchanged.
 * - 21: + `hint.v21.md` (help for a learner who is stuck), used by the hint only; the other parts are
 *   unchanged.
 * - 22: + `review-words.v22.md` (bring back a word the learner has to review when it fits), free talk only;
 *   the other parts are unchanged.
 * - 23: `image.v23.md` (a whole group, like the famous places of a city, shows two or three pictures at once)
 *   after the assignment's own example showed none in 3 of 5 tries; the other parts are unchanged.
 * - 24: + `save-for-review.v24.md` (when the partner saves a word in the review list) added to every reply;
 *   the other parts are unchanged.
 * - 25: `length.v25.md` (the learner may use Vietnamese; a question about a word gets one short Vietnamese
 *   explanation) and `save-for-review.v25.md` (no longer forbids it), asked for by the lecturer; the other
 *   parts are unchanged.
 * - 26: + `explanation-check.v26.md` (a second reading of a reply that explains a word), used by the check
 *   only, and `length.v26.md` ("từ" in a question means "the word", which a small model read as "from"); the
 *   other parts are unchanged.
 * - 27: + `word-meaning.v27.md` (the meaning of a word the learner tapped), used by that lookup only; the
 *   other parts are unchanged.
 * - 28: + `turn-note.v28.md` (under the learner's message: how to speak at the level, and in a free talk
 *   what kind of reply suits the learner now, see `talk-moves.ts`) and `length.v28.md` (that note
 *   may ask for more than 3 sentences), because every reply was praise and a question, and too simple for C1; + `correction-rewrite.v28.md`,
 *   `correction-check.v28.md` and `correction-note.v28.md` (how a local model's corrections are reviewed); the other parts are unchanged.
 * - 29: `word-meaning.v29.md` (a simple English meaning first, then the fitting entry of a dictionary), because a
 *   local model translated words wrongly; + `dictionary-note.v29.md` (under a question in Vietnamese about an
 *   English word: begin with its Vietnamese meaning) and `told-note.v29.md` (under a question of the learner about
 *   themselves: all they said in this talk); `hint.v29.md` (first say what the partner asked, always speak as the
 *   learner), because one hint in five answered an older question or spoke for the partner; +
 *   `answer-rewrite.v29.md`, `answer-check.v29.md` and `answer-stays.v29.md` (mistakes that only the question before
 *   shows: "What did you do?" – "I go home."); the other parts are unchanged.
 */
export const PROMPT_VERSION = 29;

const PART_FILE = /^(.+)\.v(\d+)\.md$/;

/** `apps/conversation-svc/prompts`, both from `src/prompts` (tests) and `dist/prompts` (build). */
export const PROMPTS_DIR = join(__dirname, '..', '..', 'prompts');

/**
 * The versioned prompt files, read once at startup; a missing part stops the service. Each part
 * uses its newest file whose version is not above the bundle version.
 */
export class PromptBundle {
  private constructor(
    private readonly parts: ReadonlyMap<string, string>,
    readonly version: number,
  ) {}

  static load(dir = PROMPTS_DIR, version = PROMPT_VERSION): PromptBundle {
    const chosen = new Map<string, { version: number; file: string }>();
    for (const file of readdirSync(dir)) {
      const match = PART_FILE.exec(file);
      const name = match?.[1];
      if (!name) continue;
      const partVersion = Number(match[2]);
      const current = chosen.get(name);
      if (partVersion <= version && (!current || partVersion > current.version)) {
        chosen.set(name, { version: partVersion, file });
      }
    }
    const parts = new Map<string, string>();
    for (const [name, { file }] of chosen) {
      const text = readFileSync(join(dir, file), 'utf8').replace(/\r\n/g, '\n');
      parts.set(name, text.trim());
    }
    return new PromptBundle(parts, version);
  }

  has(name: string): boolean {
    return this.parts.has(name);
  }

  part(name: string): string {
    const text = this.parts.get(name);
    if (text === undefined) {
      throw new Error(`Prompt part "${name}" (bundle v${this.version}) is missing`);
    }
    return text;
  }

  /** What is stored in Session.prompt_version, e.g. `free@1`. */
  versionFor(mode: ConversationMode): string {
    return `${mode}@${this.version}`;
  }
}
