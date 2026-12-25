import type { CefrLevel, ImageStep } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import { QUESTIONS_PER_STEP } from '../images/image-step';

import { ConversationModeStrategy } from './conversation-mode.strategy';
import type { ModeContext } from './conversation-mode.strategy';

/** The first line of every step instruction; the fake model and the tests read the step from it. */
export const STEP_LINE = /Image talk step (\d) of 4/;

const STEP_NAMES: Readonly<Record<ImageStep, string>> = {
  1: 'Describe',
  2: 'Guess',
  3: 'Opinion',
  4: 'Closing',
};

/** What each step asks, for a learner at A1 or A2: short, concrete, one thing at a time. */
const SIMPLE: Readonly<Record<ImageStep, string>> = {
  1: 'Ask what the learner can see. Ask about one thing in the picture (a person, a thing, a colour), with a short, easy question.',
  2: 'Ask what is happening in the picture, or what happened just before. Keep the question short and concrete.',
  3: 'Ask one easy question about what the learner thinks or likes about the picture, or whether they have seen something like it.',
  4: 'Close warmly in one or two short sentences, say one thing the learner did well, and ask if they want another picture or to stop.',
};

/** The same steps for B1 and above: reasons, details and comparisons are welcome. */
const RICH: Readonly<Record<ImageStep, string>> = {
  1: 'Ask the learner to describe the picture: what is in it, where things are, and what they notice in the details. Ask for more detail if the answer is short.',
  2: 'Ask what the learner thinks is happening, and what might have happened just before or what comes next. Ask for a reason ("What makes you think so?").',
  3: 'Ask what the learner thinks about the picture or the situation, and whether they have had a similar experience. Ask for a reason or a comparison with their own life.',
  4: 'Close warmly, say what the learner did well in one or two sentences, and offer another picture or the end of the conversation.',
};

const SIMPLE_LEVELS: readonly CefrLevel[] = ['A1', 'A2'];

/**
 * Image talk (feature 007, US2): the partner shows a real photo and guides the learner through the steps of
 * an IELTS-style picture description, Describe → Guess → Opinion → Closing. The server decides the step
 * (research R8) and tells the model through this mode's instruction, so the indicator on the page and the
 * partner agree by construction. It opens with a photo the server chose (research R9).
 *
 * Strategy pattern (https://refactoring.guru/design-patterns/strategy): `ConversationModeStrategy` for
 * guided picture talk alongside `FreeTalkMode` and `TopicTalkMode`.
 */
@Injectable()
export class ImageTalkMode extends ConversationModeStrategy {
  readonly mode = 'image' as const;
  readonly promptParts = ['image-talk'] as const;
  override readonly opensWithPicture = true;
  override readonly usesImageSteps = true;
  override readonly usesMemory = true;

  openingInstruction(context: ModeContext): string {
    const { level, opener = 'picture' } = context;
    if (opener === 'none') {
      return (
        'Start the conversation now. No picture could be found right now: say so kindly in one short, ' +
        'calm sentence, and invite the learner to ask for another picture, try another theme, or add a ' +
        'photo of their own. Never mention any photo service or technical error. Do not describe ' +
        `any picture. Keep it very short for a ${level} learner.`
      );
    }
    if (opener === 'own') {
      return (
        `Start the conversation now for a ${level} learner: greet them warmly in one short sentence ` +
        'and invite them to add a photo of their own (a trip, a dish, a pet, a chart) so you can talk ' +
        'about it together, or ask you for a picture of another topic instead. Do not describe any picture.'
      );
    }
    return (
      `Start the conversation now for a ${level} learner: in one short sentence say that you picked a ` +
      'photo to talk about, then ask the first question about what is really visible in the attached ' +
      'picture. Name one thing you can see in the question, so it fits this picture and no other. ' +
      'One question only. Describe nothing that is not in the picture.'
    );
  }

  override instructions({ level, imageStep, hasPicture, opener }: ModeContext): readonly string[] {
    if (opener === 'none' || opener === 'own') return [];
    if (hasPicture === false) return [NO_PICTURE];
    const { step, question } = imageStep ?? { step: 1 as const, question: 1 };
    const table = SIMPLE_LEVELS.includes(level) ? SIMPLE : RICH;
    const where =
      step === 4
        ? `Image talk step 4 of 4 (${STEP_NAMES[4]})`
        : `Image talk step ${step} of 4 (${STEP_NAMES[step]}), question ${Math.min(question, QUESTIONS_PER_STEP)} of ${QUESTIONS_PER_STEP}`;
    return [`${where}\n${table[step]}`];
  }
}

const NO_PICTURE =
  'No picture is in front of the learner right now. Do not ask about a picture. Invite the learner to ' +
  'ask for another picture, try another theme, or add a photo of their own.';
