import type {
  CefrLevel,
  ConversationMode,
  PartnerRole,
  TopicKind,
  TopicSnapshot,
} from '@echo-lingo/contracts';

import type { ImageStepState } from '../images/image-step';
import type { FoundMemory } from '../memory/memory.repository';

/** What a mode may use to shape the partner. */
export interface ModeContext {
  level: CefrLevel;
  /** Feature 005: the topic the conversation started with (topic and own-topic modes). */
  topic?: TopicSnapshot | null;
  /** Feature 005: target words the learner has not used yet (for the reply hint). */
  unusedWords?: readonly string[];
  /** Feature 007: where an Image talk stands (the step and which question of it), decided by the server. */
  imageStep?: ImageStepState;
  /** Feature 007: a picture is in front of the learner now (so the step's question can refer to it). */
  hasPicture?: boolean;
  /** Feature 007: how an Image talk opens: with a stock photo, with none found, or inviting the learner's own. */
  opener?: 'picture' | 'none' | 'own';
  /**
   * Feature 016: earlier facts the partner may bring up, maybe none. Unset when memory is not in use:
   * the partner then gets no word about it.
   */
  memories?: readonly FoundMemory[];
  /** Words the learner has to review and nobody said yet in this conversation. */
  reviewWords?: readonly string[];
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

  /**
   * Feature 007: the mode begins with a picture the server chooses (Image talk), so the opener request
   * carries one and the picture takes the place of the warm-up (feature 009, R13). A mode never has to be
   * named to know this (Principle III).
   */
  readonly opensWithPicture: boolean = false;
  /** Feature 007: the partner moves through the steps of a picture talk and the page shows them. */
  readonly usesImageSteps: boolean = false;
  /**
   * Feature 016 (FR-004): the learner speaks as themself here, so what they say is remembered and what
   * was remembered may be used. Off by default: on a topic they may play a role.
   */
  readonly usesMemory: boolean = false;

  /**
   * The partner may bring back words from the learner's review queue. Off by default: a topic has its own
   * target words and a picture talk its own steps.
   */
  readonly usesReviewWords: boolean = false;

  /**
   * Replies differ in length and kind (a story, an opinion, a short comment). Off by default: a scene needs
   * short lines that lead to its goals, and a picture talk has its own steps.
   */
  readonly variesReplies: boolean = false;

  /** Feature 005: the kind of topic a conversation in this mode is about; null when it has none. */
  readonly topicKind: TopicKind | null = null;

  /**
   * Feature 009 (research R5): the partner's role, a fixed rule from the mode and the topic's scenario,
   * never from learner text. It is stored on the session and never changes.
   */
  partnerRole(_scenario?: TopicSnapshot['scenario']): PartnerRole {
    return 'tutor';
  }
}
