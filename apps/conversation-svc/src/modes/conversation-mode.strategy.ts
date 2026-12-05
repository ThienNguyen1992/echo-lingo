import type { CefrLevel, ConversationMode } from '@echo-lingo/contracts';

/** What a mode may use to shape the partner. */
export interface ModeContext {
  level: CefrLevel;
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
  /** Model tools the mode allows (video, image… in later features). */
  enabledTools(): readonly string[] {
    return [];
  }
}
