import type { CefrLevel, ImageCandidate, VideoCandidate } from '@echo-lingo/contracts';

import type { ImageState } from '../images/image-state';
import type { LlmToolDeclaration } from '../llm/llm-provider';

/** What a tool may know about the turn it runs in. */
export interface ToolContext {
  userId: string;
  /** Feature 007: the session, whose shown pictures decide which photo is new. */
  sessionId: string;
  level: CefrLevel;
  /** Aborted when the learner presses Stop or the tool's deadline passes. */
  signal: AbortSignal;
  /** The topic of the video offer that waits for an answer (from the stored history), or null. */
  pendingOfferTopic: string | null;
  /** What the learner just said; empty or absent when they said nothing. */
  learnerText?: string;
  /** Feature 007: which pictures were shown lately and which are in front of the learner. */
  images: ImageState;
}

/** A photo the model chose to show, with the subject it was found for. */
export interface ShownPicture {
  subject: string;
  photo: ImageCandidate;
}

/** What running a tool came to. */
export interface ToolOutcome {
  /** What the model is told. Never holds anything it should not repeat. */
  result: Record<string, unknown>;
  /** Whether the model gets `result` and writes a line about it (a second request), or the turn ends. */
  continueWithResult: boolean;
  /** `offer_video`: the topic to store on the partner message. */
  offerTopic?: string;
  /** `suggest_youtube_video`: the videos to show as cards, from a real search. */
  videos?: VideoCandidate[];
  /** `show_image`: the photos to show as cards, from a real search and never seen in this session. */
  pictures?: ShownPicture[];
}

/**
 * Strategy pattern (https://refactoring.guru/design-patterns/strategy): one function the model may call
 * (feature 006, research R2). The turn step knows only this interface; a new tool (the image tool of
 * feature 007, `show_image`) is a new class in the registry, not a new branch in the step.
 */
export abstract class ConversationTool {
  abstract readonly declaration: LlmToolDeclaration;
  abstract execute(args: Record<string, unknown>, context: ToolContext): Promise<ToolOutcome>;
}

/** DI token of the list of tools. */
export const CONVERSATION_TOOLS = Symbol('CONVERSATION_TOOLS');
