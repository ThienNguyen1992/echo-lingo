import type { CefrLevel } from '@echo-lingo/contracts';

import type { ConversationModeStrategy } from '../modes/conversation-mode.strategy';

import type { PromptBundle } from './prompt-bundle';

/**
 * Builder pattern (https://refactoring.guru/design-patterns/builder): assembles the partner's
 * system instruction step by step from the versioned prompt files (research R6) — persona →
 * learner level → correction style → reply length → safety → the mode's own part. Each step is
 * optional for a caller, and `standard()` gives the order every conversation uses.
 */
export class PromptBuilder {
  private readonly sections: string[] = [];

  constructor(private readonly bundle: PromptBundle) {}

  /** The usual instruction for a learner level and a conversation mode. */
  static standard(bundle: PromptBundle, level: CefrLevel, mode: ConversationModeStrategy): string {
    return new PromptBuilder(bundle)
      .persona()
      .level(level)
      .correction()
      .length()
      .safety()
      .mode(mode)
      .build();
  }

  persona(): this {
    return this.add(this.bundle.part('persona'));
  }

  level(level: CefrLevel): this {
    return this.add(
      `## The learner\n\nThe learner's English level is ${level} on the CEFR scale (A1 lowest, ` +
        'C2 highest). Choose words and sentence length the learner can follow.',
    );
  }

  /** Recast rules (US3); skipped while the bundle has no `correction` part. */
  correction(): this {
    return this.bundle.has('correction') ? this.add(this.bundle.part('correction')) : this;
  }

  length(): this {
    return this.add(this.bundle.part('length'));
  }

  safety(): this {
    return this.add(this.bundle.part('safety'));
  }

  mode(strategy: ConversationModeStrategy): this {
    for (const part of strategy.promptParts) this.add(this.bundle.part(part));
    return this;
  }

  build(): string {
    return this.sections.join('\n\n');
  }

  private add(section: string): this {
    this.sections.push(section);
    return this;
  }
}
