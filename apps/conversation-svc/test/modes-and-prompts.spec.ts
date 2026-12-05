import { ApiException } from '@echo-lingo/nest-common';

import { ConversationModeStrategy } from '../src/modes/conversation-mode.strategy';
import { FreeTalkMode } from '../src/modes/free-talk.mode';
import { ConversationModeRegistry } from '../src/modes/mode.registry';
import { PromptBuilder } from '../src/prompts/prompt-builder';
import { PROMPT_VERSION, PromptBundle } from '../src/prompts/prompt-bundle';

// T019-T021 (feature 003): mode strategies, their registry, and the system instruction builder.

class TopicMode extends ConversationModeStrategy {
  readonly mode = 'topic' as const;
  readonly promptParts = [] as const;
  openingInstruction(): string {
    return 'topic';
  }
}

describe('ConversationModeRegistry', () => {
  const registry = new ConversationModeRegistry([new FreeTalkMode(), new TopicMode()]);

  it('hands out the free-talk strategy', () => {
    const free = registry.get('free');
    expect(free).toBeInstanceOf(FreeTalkMode);
    expect(free.enabledTools()).toEqual([]);
    expect(free.openingInstruction({ level: 'A1' })).toContain('A1');
  });

  it('refuses a registered mode that is not available yet, and an unknown one (400)', () => {
    for (const mode of ['topic', 'image'] as const) {
      const failure = (() => {
        try {
          return registry.get(mode);
        } catch (error) {
          return error;
        }
      })();
      expect(failure).toBeInstanceOf(ApiException);
      expect(failure).toMatchObject({ code: 'VALIDATION_FAILED' });
    }
  });
});

describe('PromptBundle and PromptBuilder', () => {
  const bundle = PromptBundle.load();

  it('loads every part the standard instruction needs', () => {
    for (const part of ['persona', 'length', 'safety', 'free-talk']) {
      expect(bundle.has(part)).toBe(true);
    }
    expect(bundle.versionFor('free')).toBe(`free@${PROMPT_VERSION}`);
    expect(() => bundle.part('nope')).toThrow(/nope\.v1\.md/);
  });

  it('builds persona → level → length → safety → mode, in that order', () => {
    const text = PromptBuilder.standard(bundle, 'B1', new FreeTalkMode());
    const order = [
      bundle.part('persona'),
      'B1 on the CEFR scale',
      bundle.part('length'),
      bundle.part('safety'),
      bundle.part('free-talk'),
    ].map((section) => text.indexOf(section));
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it('lets a caller pick only some steps', () => {
    expect(new PromptBuilder(bundle).level('C2').build()).toContain('C2');
    expect(new PromptBuilder(bundle).build()).toBe('');
  });
});
