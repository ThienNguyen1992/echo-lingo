import { seenIn } from './fake-pictures';
import type { LlmPicture, LlmRequest } from './llm-provider';

/**
 * How the scripted fake partner talks in an Image talk (feature 007): a small table that stands in for the
 * model, so the steps, the recasts and the kind pointers can be tested with no key. The step comes from the
 * line the mode's instruction carries ("Image talk step 2 of 4 … question 1 of 2"), exactly as the real model
 * gets it; what it "sees" comes only from the pictures the request was given.
 */

const IMAGE_TALK_PART = '## Image talk';
const STEP_LINE = /Image talk step (\d) of 4(?: \(\w+\), question (\d) of 2)?/;
const NO_PICTURE_LINE = 'No picture is in front of the learner';
/** Said when the learner mentions a thing that the picture does not show. */
const NOT_THERE = /\bi (?:can )?see (?:a |an |the )?(dog|cat|car|elephant|horse|plane)\b/i;
const MISTAKE = /\bthere are many boat\b/i;

const QUESTIONS: Readonly<Record<number, readonly [string, string]>> = {
  1: ['What else can you see in the picture?', 'Can you tell me more about the people there?'],
  2: [
    'What do you think is happening here? What happened just before?',
    'What do you think will happen next?',
  ],
  3: [
    'What do you think about this picture? Have you seen something like it?',
    'Is there a place like this near your home?',
  ],
  4: ['Well done! Would you like another picture, or shall we stop here?', 'Shall we stop here?'],
};

/** What the fake says in an Image talk, or `null` when the request is not one. */
export function imageTalkText(request: LlmRequest, last: string): string | null {
  if (!request.systemInstruction.includes(IMAGE_TALK_PART)) return null;
  return request.purpose === 'opener' ? opener(request) : reply(request, last);
}

function reply(request: LlmRequest, last: string): string {
  if (request.systemInstruction.includes(NO_PICTURE_LINE)) {
    return "I don't have a picture for us right now. Would you like to ask for another picture, or add a photo of your own?";
  }
  const match = STEP_LINE.exec(request.systemInstruction);
  const asks = QUESTIONS[Number(match?.[1] ?? 1)] ?? QUESTIONS[1] ?? ['', ''];
  const ask = match?.[2] === '2' ? asks[1] : asks[0];
  return `${beforeQuestion(last, request.pictures?.[0])}${ask}`;
}

/** A recast of a mistake, or a kind pointer to what the picture does show, before the question. */
function beforeQuestion(last: string, picture: LlmPicture | undefined): string {
  if (MISTAKE.test(last)) return 'Yes, there are many boats, and people are selling fruit. ';
  const wrong = NOT_THERE.exec(last)?.[1];
  if (wrong && picture && !seenIn(picture).includes(wrong.toLowerCase())) {
    return `I don't see a ${wrong.toLowerCase()} in this picture, but I can see ${seenIn(picture)}. `;
  }
  return '';
}

function opener(request: LlmRequest): string {
  const instruction = request.instruction ?? '';
  if (instruction.includes('No picture could be found')) {
    return "Sorry, I couldn't find a good photo just now. Would you like to ask for another picture, try another theme, or add a photo of your own?";
  }
  if (instruction.includes('add a photo of their own')) {
    return 'Hello! Add a photo of your own, a trip, a dish or a pet, and we will talk about it.';
  }
  const first = request.pictures?.[0];
  return `Here is a photo I picked for us. I can see ${first ? seenIn(first) : 'something nice'}. What can you see in it?`;
}
