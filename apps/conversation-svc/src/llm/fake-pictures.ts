import { UPLOAD_PLACEHOLDER } from '@echo-lingo/contracts';

import type { LlmPicture, LlmRequest } from './llm-provider';

/** The word a test sends to make the fake partner say what it sees (feature 007). */
export const FAKE_LOOK = 'trigger:look';

/** What the fake says with no picture to look at. */
export const FAKE_NO_PICTURE =
  "I can't see a picture right now. What would you like to talk about?";

/**
 * What the fake "sees", by a word of the picture's label: one thing that is in a picture with
 * that label. A picture of anything else gets the plain one. It only names something because the
 * picture was given with the request; with none it says so (the test of FR-021).
 */
const VISIBLE: ReadonlyArray<{ word: string; thing: string }> = [
  { word: 'market', thing: 'a stall with fruit and a woman selling it' },
  { word: 'stall', thing: 'a stall with fruit and a woman selling it' },
  { word: 'beach', thing: 'waves on a sandy beach' },
  { word: 'paris', thing: 'a tall iron tower' },
  { word: 'dog', thing: 'a small brown dog' },
  { word: 'noodle', thing: 'a bowl of noodles with herbs' },
];
const PLAIN = 'one clear thing in the middle of the picture';

/** The thing the fake sees in a picture, from its label. */
export function seenIn(picture: LlmPicture): string {
  const label = picture.label.toLowerCase();
  return VISIBLE.find((entry) => label.includes(entry.word))?.thing ?? PLAIN;
}

/** The fake's line when asked to look (`FAKE_LOOK`): names one thing of the first picture, then asks. */
export function lookAt(pictures: LlmPicture[] | undefined): string {
  const first = pictures?.[0];
  if (!first) return FAKE_NO_PICTURE;
  return `I can see ${seenIn(first)}. What else do you notice?`;
}

const OWN_PHOTO_GONE = 'cannot see that photo any more';

/**
 * The fake's answer to a photo the learner added (feature 007), outside an Image talk's steps: with no
 * caption it names one thing it sees; when the photo left the memory it says so and asks. `null` when the
 * request has nothing to do with an own photo.
 */
export function ownPhotoText(request: LlmRequest, last: string): string | null {
  if (request.systemInstruction.includes(OWN_PHOTO_GONE)) {
    return "I can't see your photo any more. Could you tell me about it again?";
  }
  const own = request.pictures?.some((p) => p.label.includes('own photo'));
  if (
    own &&
    last === UPLOAD_PLACEHOLDER.toLowerCase() &&
    !request.systemInstruction.includes('## Image talk')
  ) {
    return lookAt(request.pictures);
  }
  return null;
}
