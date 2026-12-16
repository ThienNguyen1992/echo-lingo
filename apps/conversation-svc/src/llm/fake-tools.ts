import type { LlmRequest, LlmToolCall } from './llm-provider';

/**
 * How the scripted fake partner uses the video tools (feature 006): a small table that stands in for
 * the model's judgement in tests, CI and local runs without a key. It looks at the learner's
 * last message and at the "pending video offer" line the prompt carries; a real model decides
 * from meaning, the fake from these few patterns. Phase 4 adds the ordinary sentences and refusals.
 */

/** Said in place of a learner message to ask for the follow-up after a watched video (feature 006). */
export const FOLLOW_UP_MARK = 'has just watched the video';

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

/** What the fake partner does for this request when tools are declared, or null for the plain reply. */
export function scriptedToolStep(request: LlmRequest, last: string): FakeToolStep | null {
  const names = new Set((request.tools ?? []).map((tool) => tool.name));
  if (names.size === 0 || request.purpose !== 'reply') return null;
  const pending = PENDING_OFFER_LINE.exec(request.systemInstruction)?.[1];
  if (names.has('suggest_youtube_video') && pending && AGREEMENT.test(last)) {
    return {
      text: 'Great choice! Let me find something for you. ',
      call: { name: 'suggest_youtube_video', args: {} },
    };
  }
  if (names.has('offer_video')) return offerStep(last);
  return null;
}

/** The line the fake writes once a tool answered (the model's "one short sentence after the result"). */
export function textAfterTool(result: Record<string, unknown>): string {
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
