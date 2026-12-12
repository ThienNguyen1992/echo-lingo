import type { CefrLevel, ConversationMode, TopicSnapshot } from '@echo-lingo/contracts';

/** What a mode may use to shape the partner. */
export interface ModeContext {
  level: CefrLevel;
  /** Feature 005: the topic the conversation started with (topic and own-topic modes). */
  topic?: TopicSnapshot | null;
  /** Feature 005: target words the learner has not used yet (for the reply hint). */
  unusedWords?: readonly string[];
}

/**
 * Strategy pattern (https://refactoring.guru/design-patterns/strategy): how the partner behaves in
 * one conversation mode (research R7). A new mode (topic, custom, image…) is a new class
 * registered in ModesModule — never a `switch (mode)` in the conversation code (Principle III).
 */
export abstract class ConversationModeStrategy {
  abstract readonly mode: ConversationMode;
  /** Names of prompt files (without `.v<n>.md`) added after the shared rules. */
  abstract readonly promptParts: readonly string[];
  /** How the partner should open the conversation (sent as the opener request). */
  abstract openingInstruction(context: ModeContext): string;
  /**
   * Text the mode adds after its prompt parts for one conversation (feature 005: the scenario and
   * the unused-word hint). None by default, so a mode without per-conversation text, like free
   * talk, needs no change (Open/Closed).
   */
  instructions(_context: ModeContext): readonly string[] {
    return [];
  }

  /** Model tools the mode allows (video, image… in later features). */
  enabledTools(): readonly string[] {
    return [];
  }
}
