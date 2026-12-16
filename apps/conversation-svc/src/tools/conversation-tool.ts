import type { CefrLevel, VideoCandidate } from '@echo-lingo/contracts';

import type { LlmToolDeclaration } from '../llm/llm-provider';

/** What a tool may know about the turn it runs in. */
export interface ToolContext {
  userId: string;
  level: CefrLevel;
  /** Aborted when the learner presses Stop or the tool's deadline passes. */
  signal: AbortSignal;
  /** The topic of the video offer that waits for an answer (from the stored history), or null. */
  pendingOfferTopic: string | null;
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
}

/**
 * Strategy pattern (https://refactoring.guru/design-patterns/strategy): one function the model may call
 * (feature 006, research R2). The turn step knows only this interface; a new tool (the image tool of
 * feature 007) is a new class in the registry, not a new branch in the step.
 */
export abstract class ConversationTool {
  abstract readonly declaration: LlmToolDeclaration;
  abstract execute(args: Record<string, unknown>, context: ToolContext): Promise<ToolOutcome>;
}

/** DI token of the list of tools. */
export const CONVERSATION_TOOLS = Symbol('CONVERSATION_TOOLS');
