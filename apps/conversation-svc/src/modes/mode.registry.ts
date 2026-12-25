import { AVAILABLE_MODES, ERROR_CODES } from '@echo-lingo/contracts';
import type { ConversationMode } from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { Inject, Injectable } from '@nestjs/common';

import { ConversationModeStrategy } from './conversation-mode.strategy';

/** DI token for the list of registered mode strategies. */
export const MODE_STRATEGIES = Symbol('MODE_STRATEGIES');

/**
 * Factory Method pattern (https://refactoring.guru/design-patterns/factory-method): hands out the
 * strategy for a mode from the strategies registered through DI (research R7). A mode is usable
 * only when it is both registered and listed in contracts' AVAILABLE_MODES.
 */
@Injectable()
export class ConversationModeRegistry {
  private readonly byMode: ReadonlyMap<ConversationMode, ConversationModeStrategy>;

  constructor(@Inject(MODE_STRATEGIES) strategies: ConversationModeStrategy[]) {
    this.byMode = new Map(strategies.map((strategy) => [strategy.mode, strategy]));
  }

  /** The strategy of `mode`; 400 VALIDATION_FAILED when the mode cannot be started yet. */
  get(mode: ConversationMode): ConversationModeStrategy {
    const strategy = this.byMode.get(mode);
    if (!strategy || !(AVAILABLE_MODES as readonly string[]).includes(mode)) {
      throw new ApiException(
        400,
        ERROR_CODES.VALIDATION_FAILED,
        `Mode "${mode}" is not available`,
        {
          mode,
        },
      );
    }
    return strategy;
  }
}
