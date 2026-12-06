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

  /**
   * The learner's level (data-model.md Session.cefr_level, fixed for the session): the common
   * introduction of `levels` plus only that level's section.
   */
  level(level: CefrLevel): this {
    return this.add(levelSection(this.bundle.part('levels'), level));
  }

  /** Recast rules (US3): show the correct form inside the reply, never lecture. */
  correction(): this {
    return this.add(this.bundle.part('correction'));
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

/** `levels` = introduction (with `{{level}}`) + one `### <level>` section per CEFR level. */
function levelSection(levels: string, level: CefrLevel): string {
  const [intro = '', ...sections] = levels.split(/^### /m);
  const own = sections.find((section) => section.startsWith(`${level}\n`));
  if (!own) throw new Error(`Prompt part "levels" has no section for ${level}`);
  const rules = own.slice(level.length).trim();
  const heading = `### How to speak at ${level}`;
  return [intro.replaceAll('{{level}}', level).trim(), heading, rules].join('\n\n');
}
