import { lookAt } from './fake-pictures';
import type { LlmPicture, LlmRequest, LlmToolCall } from './llm-provider';

/**
 * How the scripted fake partner uses the video tools (feature 006): a small table that stands in for
 * the model's judgement in tests, CI and local runs without a key. It looks at the learner's
 * last message and at the "pending video offer" line the prompt carries; a real model decides
 * from meaning, the fake from these few patterns. Phase 4 adds the ordinary sentences and refusals.
 */

/** Said in place of a learner message to ask for the follow-up after a watched video (feature 006). */
export const FOLLOW_UP_MARK = 'has just watched the video';
/** Feature 009: the stand-in learner line of a host turn (the learner stayed silent). */
export const HOST_TURN_MARK = 'stayed silent';

/** The line of the system instruction that tells the model which offer waits for an answer. */
export const PENDING_OFFER_LINE = /pending video offer: "([^"\n]+)"/i;

const WANTS_VIDEO = [
  /\b(?:can|could) you show me\b/i,
  /\bshow me (?:a |some )?(?:video|clip)/i,
  /\bi (?:want|would like|'d like) to see\b/i,
  /\bi wonder (?:what|how)\b/i,
  // Vietnamese wishes ("tôi muốn xem …", "cho mình xem …"); the offer is still in English.
  /(?:muốn xem|cho (?:tôi|mình) xem)/i,
];
/** A wish with no subject at all ("show me a video"): the partner asks what it should be about (FR-006). */
const NO_SUBJECT =
  /^\s*(?:(?:can|could) you )?(?:please )?(?:show me|cho (?:tôi|mình) xem|tôi muốn xem)\s+(?:a |some |một )?(?:videos?|clips?)?(?: please)?[\s.?!]*$/i;
const AGREEMENT =
  /^\s*(?:yes|yeah|yep|sure|ok|okay|please|of course|sounds good|vâng|dạ)(?![a-z])/i;
const KNOWN_TOPICS: Array<[RegExp, string]> = [
  [/(?<!\p{L})(?:pho|phở)(?!\p{L})/iu, 'how pho is made'],
  [/\bsushi\b/i, 'how sushi is made'],
];

/** The topic of a wish: a topic the table knows, else the words after "about" (or the whole sentence). */
export function topicOf(text: string): string {
  for (const [pattern, topic] of KNOWN_TOPICS) if (pattern.test(text)) return topic;
  const about = /\babout\s+(.+?)[\s.?!]*$/i.exec(text)?.[1];
  return (about ?? text)
    .replaceAll(/[.?!]+$/g, '')
    .trim()
    .slice(0, 120);
}

/** The subject of the pictures the system says are in front of the learner (feature 007). */
const CURRENT_PICTURES = /Pictures in front of the learner now: "([^"\n]+)"/;
const ANOTHER_PICTURE = /\banother (?:one|picture|photo|image)\b/i;

/** A wish to see a picture: the table that stands in for the model's judgement (feature 007). */
const PICTURE_WISHES: Array<{
  pattern: RegExp;
  subjects: (match: RegExpExecArray) => string;
  asked: 'yes' | 'no';
}> = [
  {
    pattern:
      /\bshow me (?:a |an |some )?(?:pictures?|photos?|images?) (?:of|about) (.+?)[\s.?!]*$/i,
    subjects: (match) => match[1] ?? '',
    asked: 'yes',
  },
  {
    pattern: /\bfamous places in paris\b/i,
    subjects: () => 'Eiffel Tower; Louvre; Arc de Triomphe',
    asked: 'no',
  },
  { pattern: /\bnothing-found\b/i, subjects: () => 'nothing-found', asked: 'no' },
  { pattern: /\bda nang\b/i, subjects: () => 'My Khe beach', asked: 'no' },
  { pattern: /\beiffel tower\b/i, subjects: () => 'Eiffel Tower', asked: 'no' },
];

/** The partner shows a picture for these sentences, whatever else it was going to say. */
function pictureStep(last: string, instruction: string): FakeToolStep | null {
  const current = CURRENT_PICTURES.exec(instruction)?.[1];
  if (current && ANOTHER_PICTURE.test(last)) {
    return {
      text: 'Sure! ',
      call: { name: 'show_image', args: { subjects: current, learner_asked: 'yes' } },
    };
  }
  for (const { pattern, subjects, asked } of PICTURE_WISHES) {
    const match = pattern.exec(last);
    if (!match) continue;
    return {
      text: 'Let me show you a picture! ',
      call: { name: 'show_image', args: { subjects: subjects(match), learner_asked: asked } },
    };
  }
  return null;
}

/** "Save the word …": the partner puts it into the review list. */
const SAVE_WISH = /\bsave (?:the )?(?:word|phrase) ["']?([^"'.?!]+)/i;

function saveStep(last: string): FakeToolStep | null {
  const phrase = SAVE_WISH.exec(last)?.[1]?.trim();
  if (!phrase) return null;
  const args = { phrase, meaning_vi: `nghĩa của ${phrase}`, example: `I use "${phrase}".` };
  return {
    text: 'Good choice! I am putting it in your review list. Can you use it in a sentence?',
    call: { name: 'save_for_review', args },
  };
}

export interface FakeToolStep {
  /** The text the fake says first. */
  text: string;
  /** The call the fake makes after the text, if any. */
  call?: LlmToolCall;
}

/** A wish to see something: a question about its subject (or about what it should be) and the call. */
function offerStep(last: string): FakeToolStep | null {
  if (!WANTS_VIDEO.some((pattern) => pattern.test(last))) return null;
  if (NO_SUBJECT.test(last)) return { text: 'Sure! What would you like the video to be about?' };
  const topic = topicOf(last);
  return {
    text: `That sounds fun! Would you like to watch a short video about ${topic}?`,
    call: { name: 'offer_video', args: { topic } },
  };
}

/** The learner agrees to the pending video offer: the partner finds the videos. */
function agreementStep(request: LlmRequest, last: string): FakeToolStep | null {
  const pending = PENDING_OFFER_LINE.exec(request.systemInstruction)?.[1];
  const declared = (request.tools ?? []).some((tool) => tool.name === 'suggest_youtube_video');
  if (!declared || !pending || !AGREEMENT.test(last)) return null;
  return {
    text: 'Great choice! Let me find something for you. ',
    call: { name: 'suggest_youtube_video', args: {} },
  };
}

/** What the fake partner does for this request when tools are declared, or null for the plain reply. */
export function scriptedToolStep(request: LlmRequest, last: string): FakeToolStep | null {
  const names = new Set((request.tools ?? []).map((tool) => tool.name));
  if (names.size === 0 || request.purpose !== 'reply') return null;
  const agreed = agreementStep(request, last);
  if (agreed) return agreed;
  const saved = names.has('save_for_review') ? saveStep(last) : null;
  if (saved) return saved;
  const picture = names.has('show_image') ? pictureStep(last, request.systemInstruction) : null;
  if (picture) return picture;
  return names.has('offer_video') ? offerStep(last) : null;
}

/** The line the fake writes once a tool answered (the model's "one short sentence after the result"). */
export function textAfterTool(
  result: Record<string, unknown>,
  call?: LlmToolCall,
  pictures?: LlmPicture[],
): string {
  if (call?.name === 'show_image') return textAfterImage(result, pictures);
  if (call?.name === 'save_for_review') {
    return result['status'] === 'ok'
      ? 'It is in your review list now.'
      : "Sorry, I couldn't save it now.";
  }
  switch (result['status']) {
    case 'ok':
      return 'Here are some videos for you. Watch one, then tell me what you think!';
    case 'none':
      return "I couldn't find a good video for that, sorry. Shall we keep talking about it?";
    case 'no_offer':
      return 'Which video do you mean? Tell me what you would like to see.';
    default:
      return "I can't show videos right now, but I'd love to keep talking. What else is on your mind?";
  }
}

/** The line after `show_image`: it looks at the photo only when the request carried it (FR-021). */
function textAfterImage(result: Record<string, unknown>, pictures?: LlmPicture[]): string {
  switch (result['status']) {
    case 'ok': {
      const shown = Array.isArray(result['pictures']) ? result['pictures'].length : 1;
      if (shown > 1)
        return 'Here are some pictures! Which of these would you like to visit first? Why?';
      if (result['cannot_see'] || !pictures?.length)
        return 'Here is a photo for you. What do you think of it?';
      return `Here you go! ${lookAt(pictures)}`;
    }
    case 'none':
      return "I couldn't find a good photo for that, sorry. Shall we keep talking about it?";
    case 'exhausted':
      return "That's all the photos I have of this. Would you like to see something else?";
    case 'too_soon':
      return "Let's keep talking about it. What else can you tell me?";
    default:
      return "I can't show pictures right now, but I'd love to keep talking. What else is on your mind?";
  }
}
